import { Event } from '@/types/event';

const fold = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Which repeating event an event belongs to: its series when the curator set one,
 * otherwise the same organiser running an event with the same title (collected
 * one date at a time from Meetup and the like).
 */
export const seriesKey = (e: Pick<Event, 'id' | 'title' | 'seriesId' | 'organizer'>): string =>
  e.seriesId ? `s:${e.seriesId}` : `t:${fold(e.organizer?.name ?? '')}|${fold(e.title)}`;

/**
 * Keeps the first event of each series it meets, so a list that is already
 * soonest first shows only the next date of a repeating event.
 */
export const nextOfEachSeries = () => {
  const seen = new Set<string>();
  return (e: Event) => {
    const key = seriesKey(e);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  };
};

/** Soonest first, one card per repeating event. */
export const nextDatesOnly = <T extends Event>(events: T[]): T[] =>
  [...events].sort((a, b) => a.date.getTime() - b.date.getTime()).filter(nextOfEachSeries()) as T[];

/** Every upcoming date of the event's series (the event itself included), soonest first. */
export const upcomingDatesOf = (event: Event, all: Event[], now = Date.now()): Event[] => {
  const key = seriesKey(event);
  const dates = all.filter(e => seriesKey(e) === key && e.date.getTime() >= now - 30 * 60 * 1000);
  if (!dates.some(e => e.id === event.id)) dates.push(event);
  return dates.sort((a, b) => a.date.getTime() - b.date.getTime());
};
