import type { Event } from '@/types/event';

/** "Coming up" keeps an event until an hour after it starts; from then on it counts as attended. */
const COMING_UP_GRACE_MS = 60 * 60 * 1000;

/** Events you registered for that have taken place, most recent first. */
export const pickAttendedEvents = (registered: Event[], now = Date.now()): Event[] =>
  registered
    .filter(e => e.date.getTime() < now - COMING_UP_GRACE_MS && (!e.endDate || e.endDate.getTime() < now))
    .sort((a, b) => b.date.getTime() - a.date.getTime());
