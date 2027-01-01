import { ReactNode, RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { Vibe } from '@/types/event';
import { ONBOARDING_INTERESTS } from '@/lib/userProfile';
import { FeedFilters, TIME_LABELS } from '@/lib/feedFilters';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

interface Props {
  value: FeedFilters;
  onChange: (f: FeedFilters) => void;
  /** The interests saved on the user's profile: ticked in the interests list until changed. */
  profileInterests: string[];
  /** Saves the ticked interests as the user's profile interests. */
  onSaveInterests: (ids: string[]) => void;
  /** Anchors for the filter tour. */
  interestsRef?: RefObject<HTMLDivElement>;
  inclusivityRef?: RefObject<HTMLDivElement>;
}

const TIMES: FeedFilters['time'][] = ['today', 'week', 'month', 'next-month', 'any'];
const VIBES: { value: Vibe; label: string }[] = [
  { value: 'chill', label: 'Chill' },
  { value: 'social', label: 'Social' },
  { value: 'lively', label: 'Lively' },
];
type Other = 'petFriendly' | 'lgbtqFriendly' | 'womenOnly';
const OTHERS: { key: Other; label: string }[] = [
  { key: 'petFriendly', label: 'Dog friendly' },
  { key: 'lgbtqFriendly', label: 'LGBTQI+ friendly' },
  { key: 'womenOnly', label: 'Women only' },
];

/** The interests ticked in the list: the chosen ones, none after Reset, otherwise the profile's. */
export const tickedInterests = (f: FeedFilters, profileInterests: string[]) =>
  f.interests.length ? f.interests : f.anyInterest ? [] : profileInterests;

/** Ticking or unticking one interest. Back to the profile's set means "My interests" again; none means every interest. */
export const toggleInterestFilter = (f: FeedFilters, profileInterests: string[], id: string): FeedFilters => {
  const current = tickedInterests(f, profileInterests);
  const next = current.includes(id) ? current.filter(x => x !== id) : [...current, id];
  const sameAsProfile =
    next.length === profileInterests.length && next.every(x => profileInterests.includes(x));
  if (next.length === 0) return { ...f, interests: [], anyInterest: true };
  if (sameAsProfile) return { ...f, interests: [], anyInterest: false };
  return { ...f, interests: next, anyInterest: false };
};

/** The label on the interests pill. */
export const interestsPillLabel = (f: FeedFilters) =>
  f.interests.length ? `Interests (${f.interests.length})` : f.anyInterest ? 'All interests' : 'My interests';

/**
 * Keeps the pills on one line: if they don't fit, "Filters" becomes an icon, and on the
 * narrowest phones the padding shrinks too. Set on the element itself, before it is painted.
 */
export const fitToolbar = (el: HTMLElement) => {
  const overflows = () => el.scrollWidth > el.clientWidth;
  el.dataset.compact = 'false';
  el.dataset.tight = 'false';
  if (overflows()) el.dataset.compact = 'true';
  if (overflows()) el.dataset.tight = 'true';
};

// `grow` shares the spare width between the pills, so the row always ends at the page edge.
const pill = (on: boolean) =>
  cn(
    'inline-flex grow shrink-0 items-center justify-center gap-1 min-h-9 rounded-full px-3 group-data-[tight=true]/bar:px-1.5 text-[13px] sm:text-sm whitespace-nowrap transition-colors',
    on ? 'bg-primary text-primary-foreground font-semibold' : 'bg-muted text-muted-foreground font-medium hover:bg-muted/80',
  );

const Row = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    role="menuitemcheckbox"
    aria-checked={on}
    onClick={onClick}
    className="flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm hover:bg-muted"
  >
    <span className="flex items-center gap-2">{children}</span>
    <Check className={cn('h-4 w-4 shrink-0 text-primary', on ? 'opacity-100' : 'opacity-0')} aria-hidden="true" />
  </button>
);

/**
 * The home feed's one filter bar: four pills filling a single row, each opening a short list.
 * It pins under the header while you scroll and drives every section below it.
 */
const HomeFilterBar = ({ value, onChange, profileInterests, onSaveInterests, interestsRef, inclusivityRef }: Props) => {
  const set = (patch: Partial<FeedFilters>) => onChange({ ...value, ...patch });
  const ticked = tickedInterests(value, profileInterests);
  const vibes = value.vibes ?? [];
  const otherCount = OTHERS.filter(o => value[o.key]).length;
  const customInterests = value.interests.length > 0 || !!value.anyInterest;
  const [timeOpen, setTimeOpen] = useState(false);

  // After every render (a label may have changed) and whenever the width or font changes.
  const toolbarRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (toolbarRef.current) fitToolbar(toolbarRef.current);
  });
  useEffect(() => {
    const el = toolbarRef.current;
    if (!el) return;
    void document.fonts?.ready.then(() => fitToolbar(el));
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => fitToolbar(el));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // A zero-height marker above the bar: once it scrolls under the header, the bar is pinned.
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setPinned(!entry.isIntersecting), {
      rootMargin: '-65px 0px 0px 0px',
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div ref={sentinelRef} aria-hidden="true" />
      <div
        data-sticky-filters
        className={`sticky top-16 z-40 border-b transition-[top,background-color,border-color] duration-200 ${
          pinned ? 'bg-card/95 backdrop-blur-lg border-border' : 'bg-transparent border-transparent'
        }`}
      >
        <div className="container px-4 md:px-6">
          <div ref={toolbarRef} role="toolbar" aria-label="Filter your feed" className="group/bar flex items-center gap-1 py-3 sm:gap-2">
            {/* Interests, with Reset beside it. */}
            <div ref={interestsRef} className="flex grow shrink-0 items-center gap-0.5 sm:gap-1">
              <Popover>
                <PopoverTrigger asChild>
                  <button type="button" className={pill(customInterests)} aria-haspopup="menu">
                    <span>{interestsPillLabel(value)}</span>
                    <ChevronDown className="hidden sm:block h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" collisionPadding={8} className="w-[min(320px,calc(100vw-16px))] p-1.5">
                  <div role="menu" aria-label="Interests" className="max-h-[min(60vh,420px)] overflow-y-auto">
                    {ONBOARDING_INTERESTS.map(i => (
                      <Row key={i.id} on={ticked.includes(i.id)} onClick={() => onChange(toggleInterestFilter(value, profileInterests, i.id))}>
                        <span aria-hidden="true">{i.icon}</span>
                        {i.label}
                      </Row>
                    ))}
                  </div>
                  {value.interests.length > 0 && (
                    <div className="border-t mt-1.5 pt-1.5 flex justify-end">
                      <button
                        type="button"
                        onClick={() => onSaveInterests(value.interests)}
                        className="rounded-md px-3 py-2 text-sm font-medium text-primary-text hover:bg-muted"
                      >
                        Save as my interests
                      </button>
                    </div>
                  )}
                </PopoverContent>
              </Popover>
              <button
                type="button"
                onClick={() => set({ interests: [], anyInterest: true })}
                disabled={ticked.length === 0}
                aria-label="Reset interests"
                title="Reset interests"
                className="inline-flex h-9 w-8 sm:w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 disabled:hover:bg-transparent"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* When: one choice. */}
            <Popover open={timeOpen} onOpenChange={setTimeOpen}>
              <PopoverTrigger asChild>
                <button type="button" className={pill(value.time !== 'any')} aria-haspopup="menu">
                  <span>{TIME_LABELS[value.time]}</span>
                  <ChevronDown className="hidden sm:block h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" collisionPadding={8} className="w-48 p-1.5">
                <div role="menu" aria-label="When">
                  {TIMES.map(t => (
                    <Row key={t} on={value.time === t} onClick={() => { set({ time: t }); setTimeOpen(false); }}>
                      {TIME_LABELS[t]}
                    </Row>
                  ))}
                </div>
              </PopoverContent>
            </Popover>

            {/* Social vibe: any number. */}
            <Popover>
              <PopoverTrigger asChild>
                <button type="button" className={pill(vibes.length > 0)} aria-haspopup="menu">
                  <span>
                    {vibes.length === 1 ? VIBES.find(v => v.value === vibes[0])!.label : (
                      <>
                        <span className="sm:hidden">Vibe</span>
                        <span className="hidden sm:inline">Social vibe</span>
                        {vibes.length > 1 && ` (${vibes.length})`}
                      </>
                    )}
                  </span>
                  <ChevronDown className="hidden sm:block h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" collisionPadding={8} className="w-48 p-1.5">
                <div role="menu" aria-label="Social vibe">
                  {VIBES.map(v => (
                    <Row
                      key={v.value}
                      on={vibes.includes(v.value)}
                      onClick={() => set({ vibes: vibes.includes(v.value) ? vibes.filter(x => x !== v.value) : [...vibes, v.value] })}
                    >
                      {v.label}
                    </Row>
                  ))}
                </div>
              </PopoverContent>
            </Popover>

            {/* Other filters: any number. */}
            <div ref={inclusivityRef} className="flex grow shrink-0">
              <Popover>
                <PopoverTrigger asChild>
                  <button type="button" className={pill(otherCount > 0)} aria-haspopup="menu">
                    <span className="inline-flex items-center whitespace-pre">
                      <SlidersHorizontal className="hidden h-4 w-4 group-data-[compact=true]/bar:block" aria-hidden="true" />
                      <span className="group-data-[compact=true]/bar:sr-only">
                        <span className="sm:hidden">Filters</span>
                        <span className="hidden sm:inline">Other filters</span>
                      </span>
                      {otherCount > 0 && ` (${otherCount})`}
                    </span>
                    <ChevronDown className="hidden sm:block h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" collisionPadding={8} className="w-56 p-1.5">
                  <div role="menu" aria-label="Other filters">
                    {OTHERS.map(o => (
                      <Row key={o.key} on={value[o.key]} onClick={() => set({ [o.key]: !value[o.key] } as Partial<FeedFilters>)}>
                        {o.label}
                      </Row>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default HomeFilterBar;
