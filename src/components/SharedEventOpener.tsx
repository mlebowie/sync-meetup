import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import EventCard from './EventCard';
import { useEvents } from '@/context/EventsContext';
import { Event, Participant } from '@/types/event';
import { resolveSharedEventId } from '@/lib/movedEvents';

interface Props {
  guest: boolean;
  onAttend?: (eventId: string) => void;
  onParticipantClick?: (participant: Participant) => void;
  onOpenGroupChat?: (event: Event) => void;
}

/**
 * A link someone shared to one event (/?event=<id>, from "Invite a new friend") opens that event's details,
 * whether or not the event is in the visitor's feed. The card itself stays hidden; its details window and
 * sign-up steps work exactly as from the feed, for guests and members.
 */
const SharedEventOpener = ({ guest, onAttend, onParticipantClick, onOpenGroupChat }: Props) => {
  const [searchParams, setSearchParams] = useSearchParams();
  // Private events open here too: the shared link is the only way in.
  const { allEvents: events, loading } = useEvents();
  // Also covers older shared links that carried a search too (?q=...&event=...).
  const linkedId = resolveSharedEventId(searchParams.get('event'));
  const [event, setEvent] = useState<Event | null>(null);

  useEffect(() => {
    if (!linkedId || loading) return;
    setEvent(events.find(e => e.id === linkedId) ?? null);
    // Clear the link either way, so a reload or an event that has gone doesn't keep trying.
    const next = new URLSearchParams(searchParams);
    next.delete('event');
    next.delete('q');
    setSearchParams(next, { replace: true });
  }, [linkedId, loading, events, searchParams, setSearchParams]);

  // Opens once the link above is cleared: the open details then put the event's link in the address bar.
  if (!event || linkedId) return null;
  return (
    <div hidden>
      <EventCard
        key={event.id}
        event={event}
        guest={guest}
        onAttend={onAttend}
        onParticipantClick={onParticipantClick}
        onOpenGroupChat={onOpenGroupChat}
        openDetailsOnMount
        onDetailsClosed={() => setEvent(null)}
      />
    </div>
  );
};

export default SharedEventOpener;
