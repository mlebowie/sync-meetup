import { Event } from '@/types/event';

/** "MXM Art Center · Foz" when the neighbourhood is known, otherwise the address as before. */
export const venueLine = (e: Pick<Event, 'location' | 'venueName' | 'neighbourhood'>): string =>
  e.neighbourhood ? `${e.venueName || e.location} · ${e.neighbourhood}` : e.location;
