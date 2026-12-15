import { useEvents } from '@/context/EventsContext';
import { useAttending } from '@/context/AttendingContext';
import { useConnectionsDb } from '@/lib/connectionsDb';

/**
 * Whether the member has been to at least one event. The feed only holds upcoming events,
 * so a past one also counts from the database: a confirmed check-in, an open tagging
 * window or a connection.
 */
export const useBeenToAnEvent = (now = Date.now()) => {
  const { events } = useEvents();
  const { getAttendingEvents } = useAttending();
  const db = useConnectionsDb();
  return (
    getAttendingEvents(events).some(e => e.date.getTime() < now) ||
    [...db.attendance.values()].some(a => a.confirmed) ||
    db.toTag.length > 0 ||
    db.connections.size > 0
  );
};
