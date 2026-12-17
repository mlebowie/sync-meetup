import { useMemo } from 'react';
import { Event, Participant } from '@/types/event';
import { useEvents } from '@/context/EventsContext';
import { useAttending } from '@/context/AttendingContext';
import { useBeenToAnEvent } from '@/hooks/useBeenToAnEvent';
import { pickHappeningToday, pickJustAdded } from '@/lib/memberStart';
import EventCarousel from './EventCarousel';

interface Props {
  profileInterests: string[];
  onAttend: (id: string) => void;
  onParticipantClick?: (p: Participant) => void;
  onOpenGroupChat?: (e: Event) => void;
}

/**
 * Just added: events published in the last 24 hours, for returning members (lib/memberStart.ts
 * pickJustAdded). Leaves out the event featured at the top of the page.
 */
const JustAddedSection = ({ profileInterests, onAttend, onParticipantClick, onOpenGroupChat }: Props) => {
  const { events, loading } = useEvents();
  const { isAttending } = useAttending();
  const returning = useBeenToAnEvent();

  const justAdded = useMemo(() => {
    if (!returning || loading) return [];
    const featured = pickHappeningToday(events, profileInterests, isAttending)?.event.id;
    return pickJustAdded(events, profileInterests, isAttending, featured);
  }, [returning, loading, events, profileInterests, isAttending]);

  if (justAdded.length === 0) return null;

  return (
    <section className="py-8 md:py-10" aria-labelledby="just-added-title">
      <div className="container px-4 md:px-6">
        <div className="mb-5">
          <h2 id="just-added-title" className="text-xl md:text-2xl font-light tracking-[0.015em] text-foreground">Just added</h2>
          <p className="text-sm text-muted-foreground mt-1">New on SYNC since yesterday.</p>
        </div>
        <EventCarousel
          events={justAdded}
          onAttend={onAttend}
          onParticipantClick={onParticipantClick}
          onOpenGroupChat={onOpenGroupChat}
        />
      </div>
    </section>
  );
};

export default JustAddedSection;
