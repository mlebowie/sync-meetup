/**
 * Events that were re-created under a new id after their link was shared: the old link opens the new event.
 * Founders Run Club Christmas Run (12 Dec 2026): the link sent to attendees carried the first id.
 */
export const MOVED_EVENTS: Record<string, string> = {
  '31018f22-b065-42a4-9129-b5e2ed7e7dd7': '3ba7003e-2e2b-4215-b20f-6f13f4819e1f',
};

export const resolveSharedEventId = (id: string | null) => (id ? MOVED_EVENTS[id.toLowerCase()] ?? id : null);
