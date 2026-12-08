import { useMemo, useState } from 'react';
import { Event, Participant } from '@/types/event';
import { useEvents } from '@/context/EventsContext';
import { FeedFilters } from '@/lib/feedFilters';
import EventCarousel from './EventCarousel';
import ExpandableEventGrid from './ExpandableEventGrid';

interface Props {
  /** Only the inclusivity toggles apply here (Women only, LGBTQ+, Pet friendly). */
  filters?: FeedFilters;
  onAttend: (id: string) => void;
  onParticipantClick?: (p: Participant) => void;
  onOpenGroupChat?: (event: Event) => void;
  guest?: boolean;
}

const MAX_SHOWN = 15;

/** Keeps the first event of each series it meets (events without a series always pass). */
export const nextOfEachSeries = () => {
  const seen = new Set<string>();
  return (e: Event) => {
    if (!e.seriesId) return true;
    if (seen.has(e.seriesId)) return false;
    seen.add(e.seriesId);
    return true;
  };
};

/** The partners with events coming up, most events first, then by name. */
export const partnerNames = (events: Event[]) => {
  const counts = new Map<string, number>();
  for (const e of events) {
    const name = e.organizer?.name?.trim();
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name]) => name);
};

const chip = (active: boolean) =>
  `shrink-0 whitespace-nowrap inline-flex items-center min-h-9 px-3.5 rounded-full text-sm transition-colors ${
    active
      ? 'bg-primary text-primary-foreground font-semibold'
      : 'bg-muted text-muted-foreground font-medium hover:bg-muted/80'
  }`;

/**
 * Upcoming events from SYNC's community partners (the `sync-partner` tag), the
 * ones the curator featured first, then by date. Shown to every member whatever
 * their interests; a member's Women only, LGBTQ+ and Pet friendly toggles still
 * apply. Hidden while the sample set is showing or when no partner event is
 * coming up.
 */
const FeaturedPartnerSection = ({ filters, onAttend, onParticipantClick, onOpenGroupChat, guest = false }: Props) => {
  const { events, isLive } = useEvents();
  const [showAll, setShowAll] = useState(false);
  const [partner, setPartner] = useState<string | null>(null);

  const allPartnerEvents = useMemo(() => {
    if (!isLive) return [];
    const now = Date.now();
    return events
      .filter(e => e.partner && e.date.getTime() >= now - 30 * 60 * 1000)
      .filter(e => !filters?.womenOnly || e.womenOnly)
      .filter(e => !filters?.lgbtqFriendly || e.lgbtqFriendly)
      .filter(e => !filters?.petFriendly || e.petFriendly)
      // A recurring event shows once: its next date (the card says how often it repeats).
      .sort((a, b) => a.date.getTime() - b.date.getTime())
      .filter(nextOfEachSeries())
      .sort((a, b) => Number(!!b.featured) - Number(!!a.featured) || a.date.getTime() - b.date.getTime());
  }, [events, isLive, filters?.womenOnly, filters?.lgbtqFriendly, filters?.petFriendly]);

  const partners = useMemo(() => partnerNames(allPartnerEvents), [allPartnerEvents]);
  // A partner whose events have all gone (or been filtered out) falls back to every partner.
  const selected = partner && partners.includes(partner) ? partner : null;

  const partnerEvents = useMemo(
    () =>
      (selected ? allPartnerEvents.filter(e => e.organizer?.name?.trim() === selected) : allPartnerEvents).slice(0, MAX_SHOWN),
    [allPartnerEvents, selected],
  );

  if (allPartnerEvents.length === 0) return null;

  return (
    <section className="py-8 md:py-10">
      <div className="container px-4 md:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
          <div>
            <h2 className="text-xl md:text-2xl font-light tracking-[0.015em] text-foreground">Our community partners</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Gatherings hosted by the Porto communities SYNC works with.
            </p>
          </div>
          {partnerEvents.length > 3 && (
            <button
              type="button"
              onClick={() => setShowAll(v => !v)}
              className="text-sm font-semibold text-primary-text hover:underline"
            >
              {showAll ? 'Show as carousel' : `See all (${partnerEvents.length})`}
            </button>
          )}
        </div>
        {partners.length > 1 && (
          <div
            role="group"
            aria-label="Filter by partner"
            className="-mx-4 px-4 mb-5 flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:px-0 md:flex-wrap"
          >
            <button type="button" aria-pressed={!selected} onClick={() => setPartner(null)} className={chip(!selected)}>
              All partners
            </button>
            {partners.map(name => (
              <button
                key={name}
                type="button"
                aria-pressed={selected === name}
                onClick={() => setPartner(selected === name ? null : name)}
                className={chip(selected === name)}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        {showAll ? (
          <ExpandableEventGrid
            key={selected ?? 'all'}
            events={partnerEvents}
            onAttend={onAttend}
            onParticipantClick={onParticipantClick}
            onOpenGroupChat={onOpenGroupChat}
            guest={guest}
          />
        ) : (
          <EventCarousel
            key={selected ?? 'all'}
            events={partnerEvents}
            onAttend={onAttend}
            onParticipantClick={onParticipantClick}
            onOpenGroupChat={onOpenGroupChat}
            guest={guest}
          />
        )}
      </div>
    </section>
  );
};

export default FeaturedPartnerSection;
