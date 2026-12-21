import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { RACE_READY, Spotlight } from '@/lib/spotlight';

/** Where a section added in /curate can sit: after one of the homefeed's built-in sections, or first. */
export type SectionAnchor = 'start' | 'member-start' | 'partners' | 'friends-love' | 'recommended' | 'just-added' | 'popular';

/** The homefeed's built-in sections, top to bottom, as members see them. */
export const BUILT_IN_SECTIONS: { anchor: Exclude<SectionAnchor, 'start'>; label: string }[] = [
  { anchor: 'member-start', label: 'Happening today' },
  { anchor: 'partners', label: 'Our community partners' },
  { anchor: 'friends-love', label: 'Build a new habit and find your people' },
  { anchor: 'recommended', label: 'Recommended for you' },
  { anchor: 'just-added', label: 'Just added' },
  { anchor: 'popular', label: 'Popular & Trending' },
];
const ANCHORS: SectionAnchor[] = ['start', ...BUILT_IN_SECTIONS.map((b) => b.anchor)];

export interface HomeSection extends Spotlight {
  afterSection: SectionAnchor;
  position: number;
}

export interface HomeSectionRow {
  id: string;
  headline: string;
  subheading: string;
  interest_ids: string[] | null;
  after_section: string;
  position: number;
  active: boolean;
}

// Events listed in the code before sections moved to the database stay in their section.
const LISTED_EVENT_IDS: Record<string, string[]> = { [RACE_READY.id]: RACE_READY.eventIds };

export const rowToSection = (r: HomeSectionRow): HomeSection => ({
  id: r.id,
  headline: r.headline,
  subheading: r.subheading,
  interestIds: r.interest_ids ?? [],
  eventIds: LISTED_EVENT_IDS[r.id] ?? [],
  afterSection: (ANCHORS.includes(r.after_section as SectionAnchor) ? r.after_section : 'partners') as SectionAnchor,
  position: r.position,
});

/** Used until the home_sections table exists, so the homefeed looks as it did. */
export const FALLBACK_SECTIONS: HomeSection[] = [{ ...RACE_READY, afterSection: 'partners', position: 0 }];

/** The sections that sit straight after one spot, in order. */
export const sectionsAfter = (sections: HomeSection[], anchor: SectionAnchor) =>
  sections.filter((s) => s.afterSection === anchor).sort((a, b) => a.position - b.position);

export type LayoutItem =
  | { kind: 'built-in'; anchor: Exclude<SectionAnchor, 'start'>; label: string }
  | { kind: 'section'; section: HomeSection };

/** Every section of the homefeed, built-in and added, top to bottom. */
export const homeLayout = (sections: HomeSection[]): LayoutItem[] =>
  ANCHORS.flatMap((anchor) => [
    ...BUILT_IN_SECTIONS.filter((b) => b.anchor === anchor).map((b) => ({ kind: 'built-in' as const, ...b })),
    ...sectionsAfter(sections, anchor).map((section) => ({ kind: 'section' as const, section })),
  ]);

/** Moves one added section up or down past its neighbour, built-in or added. */
export const moveInLayout = (items: LayoutItem[], id: string, step: -1 | 1): LayoutItem[] => {
  const i = items.findIndex((it) => it.kind === 'section' && it.section.id === id);
  const j = i + step;
  if (i < 0 || j < 0 || j >= items.length) return items;
  const next = [...items];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
};

/** Reads each added section's spot back from a layout: the built-in section above it, and its order there. */
export const placesFromLayout = (items: LayoutItem[]) => {
  const places = new Map<string, { afterSection: SectionAnchor; position: number }>();
  let anchor: SectionAnchor = 'start';
  let position = 0;
  for (const it of items) {
    if (it.kind === 'built-in') {
      anchor = it.anchor;
      position = 0;
    } else {
      places.set(it.section.id, { afterSection: anchor, position: position++ });
    }
  }
  return places;
};

/** A section id from its title: "Get Race Ready!" → "get-race-ready". */
export const sectionId = (headline: string, taken: string[]) => {
  const base =
    headline
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || 'section';
  let id = base.length >= 2 ? base : `${base}-section`;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
};

// One copy for the whole app: the homefeed and /curate both read it, and /curate refreshes it.
let cache: HomeSection[] | null = null;
let fromTable = false;
const listeners = new Set<() => void>();

export const loadHomeSections = async () => {
  const { data, error } = await supabase
    .from('home_sections' as never)
    .select('id, headline, subheading, interest_ids, after_section, position, active')
    .eq('active', true);
  // Before the migration runs the table is missing: keep the section from the code.
  fromTable = !error;
  cache = error ? FALLBACK_SECTIONS : ((data ?? []) as unknown as HomeSectionRow[]).map(rowToSection);
  listeners.forEach((l) => l());
  return cache;
};

/** The homefeed's added sections; `ready` is false until they have loaded. */
export const useHomeSections = () => {
  const [, setTick] = useState(0);
  useEffect(() => {
    const l = () => setTick((t) => t + 1);
    listeners.add(l);
    if (!cache) loadHomeSections();
    return () => {
      listeners.delete(l);
    };
  }, []);
  return { sections: cache ?? FALLBACK_SECTIONS, ready: !!cache, editable: fromTable, reload: loadHomeSections };
};
