import { useMemo } from 'react';
import { Event, Participant } from '@/types/event';
import { useEvents } from '@/context/EventsContext';
import { Spotlight, spotlightEvents } from '@/lib/spotlight';
import EventCarousel from './EventCarousel';

interface Props {
  spotlight: Spotlight;
  profileInterests: string[];
  onAttend: (id: string) => void;
  onParticipantClick?: (p: Participant) => void;
  onOpenGroupChat?: (e: Event) => void;
}

/** A hand-picked set of events for members with certain interests (see lib/spotlight.ts). */
const SpotlightSection = ({ spotlight, profileInterests, onAttend, onParticipantClick, onOpenGroupChat }: Props) => {
  const { events } = useEvents();
  const shown = useMemo(
    () => spotlightEvents(spotlight, events, profileInterests),
    [spotlight, events, profileInterests],
  );

  if (shown.length === 0) return null;

  return (
    <section className="py-8 md:py-10" aria-labelledby={`${spotlight.id}-title`}>
      <div className="container px-4 md:px-6">
        <div className="mb-5">
          <h2 id={`${spotlight.id}-title`} className="text-xl md:text-2xl font-light tracking-[0.015em] text-foreground">
            {spotlight.headline}
          </h2>
          <p className="text-sm text-muted-foreground mt-1 max-w-prose">{spotlight.subheading}</p>
        </div>
        <EventCarousel
          events={shown}
          onAttend={onAttend}
          onParticipantClick={onParticipantClick}
          onOpenGroupChat={onOpenGroupChat}
        />
      </div>
    </section>
  );
};

export default SpotlightSection;
