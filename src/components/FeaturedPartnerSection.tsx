import { useEffect, useMemo, useState } from 'react';
import { Event, Participant } from '@/types/event';
import { useEvents } from '@/context/EventsContext';
import { FeedFilters, applyFeedFilters } from '@/lib/feedFilters';
import { nextOfEachSeries } from '@/lib/series';
import { useIsMobile } from '@/hooks/use-mobile';
import {
  CommunityPartner,
  datesLine,
  eventsOfPartner,
  findPartner,
  loadCommunityPartners,
  neighbourhoodOf,
  partnerPills,
} from '@/lib/communityPartners';
import PartnerHostCard from './PartnerHostCard';
import PartnerSelect from './PartnerSelect';
import PartnerCardDeck from './PartnerCardDeck';
import EventCard from './EventCard';
import EventCarousel from './EventCarousel';
import ExpandableEventGrid from './ExpandableEventGrid';

interface Props {
  /** The home filter bar. Interest chips apply once one is picked; with "My interests" every partner shows. */
  filters?: FeedFilters;
  onAttend: (id: string) => void;
  onParticipantClick?: (p: Participant) => void;
  onOpenGroupChat?: (event: Event) => void;
  guest?: boolean;
}

const MAX_SHOWN = 15;

export { nextOfEachSeries } from '@/lib/series';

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
 * Upcoming events from SYNC's community partners (the `sync-partner` tag),
 * soonest first. Every partner shows while "My interests" is on; picking interest
 * chips, a time, a group size or the Women only, LGBTQ+ and Pet friendly toggles
 * narrows them like the rest of the feed. Partners chosen in /curate keep their pill with nothing coming up.
 * Picking a partner adds a host card about them: beside their events, or over the first one on phones,
 * where the pills are a drop-down. Hidden while the sample set is showing or when there is
 * no partner at all.
 */
const FeaturedPartnerSection = ({ filters, onAttend, onParticipantClick, onOpenGroupChat, guest = false }: Props) => {
  const { events, isLive } = useEvents();
  const isMobile = useIsMobile();
  const [showAll, setShowAll] = useState(false);
  const [partner, setPartner] = useState<string | null>(null);

  const [listed, setListed] = useState<CommunityPartner[]>([]);

  useEffect(() => {
    let active = true;
    loadCommunityPartners().then(list => active && setListed(list));
    return () => {
      active = false;
    };
  }, []);

  /** Every coming partner date, before the filter bar. */
  const upcoming = useMemo(() => {
    if (!isLive) return [];
    const now = Date.now();
    return events.filter(e => e.partner && e.date.getTime() >= now - 30 * 60 * 1000);
  }, [events, isLive]);

  const allPartnerEvents = useMemo(() => {
    return (filters ? applyFeedFilters(upcoming, filters, [], { allInterestsByDefault: true }) : upcoming)
      // A recurring event shows once: its next date (the card says how often it repeats).
      .sort((a, b) => a.date.getTime() - b.date.getTime())
      .filter(nextOfEachSeries());
  }, [upcoming, filters]);

  // Pills stay put while the filter bar changes: the order comes from the unfiltered dates.
  const partners = useMemo(() => partnerPills(partnerNames(upcoming), listed), [upcoming, listed]);
  const selected = partner && partners.includes(partner) ? partner : null;

  const partnerEvents = useMemo(
    () =>
      (selected ? eventsOfPartner(allPartnerEvents, selected, listed) : allPartnerEvents).slice(0, MAX_SHOWN),
    [allPartnerEvents, selected, listed],
  );

  if (!isLive || partners.length === 0) return null;

  const theirDates = selected ? eventsOfPartner(upcoming, selected, listed) : [];
  const profile = selected ? findPartner(selected, listed) : undefined;
  // On phones the host card covers their event, which shows for a moment first.
  const deck = isMobile && !!selected && partnerEvents.length > 0 && !(showAll && partnerEvents.length > 3);
  const hostCard = selected && (
    <PartnerHostCard
      key={selected}
      name={selected}
      bio={profile?.bio ?? theirDates.find(e => e.organizer?.bio)?.organizer?.bio}
      dates={datesLine(theirDates)}
      neighbourhood={profile ? profile.neighbourhood : neighbourhoodOf(theirDates)}
      logoUrl={profile?.logo_url}
      photoUrl={profile?.photo_url}
      delay={deck ? 350 : 0}
    />
  );
  // Dates that exist but don't match the filter bar aren't "no events".
  const filteredOut = partnerEvents.length === 0 && (selected ? theirDates : upcoming).length > 0;

  const card = (e: Event) => (
    <div key={e.id} id={`event-${e.id}`} className="scroll-mt-24">
      <EventCard
        event={e}
        onAttend={onAttend}
        onParticipantClick={onParticipantClick}
        onOpenGroupChat={onOpenGroupChat}
        guest={guest}
      />
    </div>
  );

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
          <div className="mb-5 md:hidden">
            <PartnerSelect
              withEvents={partners.filter(name => eventsOfPartner(upcoming, name, listed).length > 0)}
              withoutEvents={partners.filter(name => eventsOfPartner(upcoming, name, listed).length === 0)}
              value={selected}
              onChange={setPartner}
            />
          </div>
        )}
        {partners.length > 1 && (
          <div role="group" aria-label="Filter by partner" className="mb-5 hidden md:flex flex-wrap gap-2">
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
        {partnerEvents.length === 0 && (filteredOut || !selected) && (
          <p className="mb-4 text-sm text-muted-foreground">
            {filteredOut
              ? `${selected ? `${selected}'s events don't` : 'No partner events'} match your filters.`
              : 'No partner events coming up right now.'}
          </p>
        )}
        {showAll && partnerEvents.length > 3 ? (
          <>
          {hostCard && <div className="mb-6 max-w-xl">{hostCard}</div>}
          <ExpandableEventGrid
            key={selected ?? 'all'}
            events={partnerEvents}
            onAttend={onAttend}
            onParticipantClick={onParticipantClick}
            onOpenGroupChat={onOpenGroupChat}
            guest={guest}
          />
          </>
        ) : deck ? (
          <PartnerCardDeck
            key={selected}
            first={card(partnerEvents[0])}
            host={hostCard}
            rest={partnerEvents.slice(1).map(card)}
          />
        ) : (
          <EventCarousel
            key={selected ?? 'all'}
            events={partnerEvents}
            onAttend={onAttend}
            onParticipantClick={onParticipantClick}
            onOpenGroupChat={onOpenGroupChat}
            guest={guest}
            trailing={hostCard || undefined}
          />
        )}
      </div>
    </section>
  );
};

export default FeaturedPartnerSection;
