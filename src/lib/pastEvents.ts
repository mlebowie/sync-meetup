import type { ConnectionsDbState } from '@/lib/connectionsDb';
import type { Event } from '@/types/event';

/** An event without an end time counts as over two hours after it starts (when it leaves the feed). */
const DEFAULT_LENGTH_MS = 2 * 3600_000;

export const eventIsOver = (e: Pick<Event, 'date' | 'endsAt'>, now = Date.now()): boolean =>
  (e.endsAt?.getTime() ?? e.date.getTime() + DEFAULT_LENGTH_MS) < now;

/**
 * Events the member registered for that are over, latest first. Leaves out the ones they said they
 * missed, and events taken out of the feed unless they confirmed they went.
 */
export const pastEventsFor = (db: Pick<ConnectionsDbState, 'attendance' | 'events'>, now = Date.now()): Event[] =>
  [...db.attendance.entries()]
    .flatMap(([id, a]) => {
      const e = db.events.get(id);
      return e && !a.didNotGo && (a.confirmed || !e.hidden) && eventIsOver(e, now) ? [e] : [];
    })
    .sort((a, b) => b.date.getTime() - a.date.getTime());
