import { useEffect, useMemo, useRef, useState } from 'react';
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
  weeklyDay,
} from '@/lib/communityPartners';
import PartnerHostCard from './PartnerHostCard';
import PartnerSelect from './PartnerSelect';
import PartnerCardDeck from './PartnerCardDeck';
import PartnerStack from './PartnerStack';
import EventCard from './EventCard';
import CardCarousel from './CardCarousel';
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
/** Below the header, filter bar and drop-down on phones: matches scroll-mt on the cards. */
const STUCK = 192;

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
 * SYNC's community partners. "All partners" shows a host card for each, in one row (on phones with their
 * events peeking out behind). Picking one, by its pill or the photo or name on its card, shows its host card and then
 * its upcoming events (the `sync-partner` tag), soonest first; on phones they are swiped over the host card
 * and the pills are a drop-down. The home filter bar narrows those events. Partners chosen in /curate keep
 * their pill and card with nothing coming up. Hidden while the sample set is showing or when there is
 * no partner at all.
 */
const FeaturedPartnerSection = ({ filters, onAttend, onParticipantClick, onOpenGroupChat, guest = false }: Props) => {
  const { events, isLive } = useEvents();
  const isMobile = useIsMobile();
  const [showAll, setShowAll] = useState(false);
  const [partner, setPartner] = useState<string | null>(null);
  /** Opened from "View upcoming dates": phones go straight to the events. */
  const [toEvents, setToEvents] = useState(false);

  const contentRef = useRef<HTMLDivElement>(null);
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
    () => (selected ? eventsOfPartner(allPartnerEvents, selected, listed).slice(0, MAX_SHOWN) : []),
    [allPartnerEvents, selected, listed],
  );

  if (!isLive || partners.length === 0) return null;

  const theirDates = selected ? eventsOfPartner(upcoming, selected, listed) : [];
  // On phones their events are swiped over the host card.
  const deck = isMobile && !!selected && partnerEvents.length > 0 && !(showAll && partnerEvents.length > 3);

  const hostCardOf = (name: string, onOpen?: (toEvents: boolean) => void) => {
    const dates = eventsOfPartner(upcoming, name, listed);
    const profile = findPartner(name, listed);
    return (
      <PartnerHostCard
        key={name}
        name={name}
        bio={profile?.bio ?? dates.find(e => e.organizer?.bio)?.organizer?.bio}
        // Among all the partners, the button stands in for the number of dates.
        dates={onOpen && dates.length > 0 ? weeklyDay(dates) : datesLine(dates)}
        neighbourhood={profile ? profile.neighbourhood : neighbourhoodOf(dates)}
        logoUrl={profile?.logo_url}
        photoUrl={profile?.photo_url}
        websiteUrl={profile?.website_url}
        instagram={profile?.instagram}
        onOpen={onOpen && (() => onOpen(false))}
        onViewDates={onOpen && dates.length > 0 ? () => onOpen(true) : undefined}
      />
    );
  };
  const hostCard = selected && hostCardOf(selected);

  /** Picks a partner, or all of them. On phones, further down the section, brings the start of the new cards back into view. */
  const pick = (name: string | null, events = false) => {
    setPartner(name);
    setToEvents(events);
    const content = contentRef.current;
    if (isMobile && content && content.getBoundingClientRect().top < STUCK) content.scrollIntoView({ block: 'start' });
  };

  /** From the photo, name or button on a card: the same as its pill. Focus stays here, as the button it was on goes away. */
  const open = (name: string, events: boolean) => {
    pick(name, events);
    contentRef.current?.focus({ preventScroll: true });
  };

  const card = (e: Event) => (
    <div key={e.id} id={`event-${e.id}`} className="h-full scroll-mt-24">
      <EventCard
        event={e}
        fillHeight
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
          /* Stays under the filter bar (its bottom edge is 125px down) while the section is on screen. */
          <div className="sticky top-[124px] z-30 pointer-events-none -mx-4 mb-3 px-4 py-2 [&>*]:pointer-events-auto md:hidden">
            <PartnerSelect
              withEvents={partners.filter(name => eventsOfPartner(upcoming, name, listed).length > 0)}
              withoutEvents={partners.filter(name => eventsOfPartner(upcoming, name, listed).length === 0)}
              value={selected}
              onChange={pick}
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
        {/* Dates that exist but don't match the filter bar aren't "no events". */}
        {selected && partnerEvents.length === 0 && theirDates.length > 0 && (
          <p className="mb-4 text-sm text-muted-foreground">{selected}'s events don't match your filters.</p>
        )}
        <div ref={contentRef} tabIndex={-1} className="scroll-mt-[192px] outline-none">
        {!selected ? (
          <CardCarousel arrows={partners.length > 1} hideBackAtStart>
            {partners.map(name => (
              <div key={name} className="snap-start shrink-0 w-[85%] sm:w-[48%] lg:w-[31.5%]">
                <PartnerStack
                  images={eventsOfPartner(upcoming, name, listed)
                    .sort((a, b) => a.date.getTime() - b.date.getTime())
                    .filter(nextOfEachSeries())
                    .slice(0, 2)
                    .map(e => e.imageUrl)}
                >
                  {hostCardOf(name, events => open(name, events))}
                </PartnerStack>
              </div>
            ))}
          </CardCarousel>
        ) : showAll && partnerEvents.length > 3 ? (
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
            host={hostCard}
            events={partnerEvents.map(card)}
            startAtEvents={toEvents}
          />
        ) : (
          <EventCarousel
            key={selected ?? 'all'}
            events={partnerEvents}
            onAttend={onAttend}
            onParticipantClick={onParticipantClick}
            onOpenGroupChat={onOpenGroupChat}
            guest={guest}
            leading={hostCard || undefined}
          />
        )}
        </div>
      </div>
    </section>
  );
};

export default FeaturedPartnerSection;
