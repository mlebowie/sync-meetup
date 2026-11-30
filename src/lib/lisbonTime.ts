/** Converts a wall-clock date and time in Porto into an ISO timestamp. */
export function lisbonToIso(date: string, time: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const asUtc = Date.UTC(y, m - 1, d, hh, mm);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Lisbon',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(asUtc));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const shown = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return new Date(asUtc - (shown - asUtc)).toISOString();
}

/** Splits an ISO timestamp into its Porto date (YYYY-MM-DD) and time (HH:MM). */
export function isoToLisbon(iso: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Lisbon',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` };
}

/**
 * True for an event that runs over several days, such as a market from 5 to 8
 * December. An evening that runs past midnight (23:00–01:00) is not one.
 */
export function isMultiDay(startIso: string, endIso?: string | null): boolean {
  return !!endIso && new Date(endIso).getTime() - new Date(startIso).getTime() >= 24 * 3600_000;
}

/**
 * When an event ends, from the form's Porto date and times. With a last day
 * after the first (a market from 5 to 8 Dec) it ends at closing time on that
 * day, or at its end with no closing time. Otherwise an end time earlier than
 * the start (23:00–01:00) runs past midnight.
 */
export function endsAtIso(date: string, start: string, end?: string | null, lastDay?: string | null): string | null {
  if (lastDay && lastDay > date) return lisbonToIso(lastDay, end || '23:59');
  if (!end) return null;
  const startsAt = lisbonToIso(date, start);
  const endsAt = lisbonToIso(date, end);
  return endsAt > startsAt ? endsAt : new Date(new Date(endsAt).getTime() + 86_400_000).toISOString();
}

/** The time shown on an event card: "19:00", or "19:00–21:00" with an end time. */
export function timeLabelFor(start: string, end?: string | null): string {
  return end ? `${start}–${end}` : start;
}
