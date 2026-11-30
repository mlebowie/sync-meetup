import { format, isSameDay, isSameMonth } from 'date-fns';

/**
 * The day shown on an event: "Fri, Dec 5", or a range for an event over
 * several days: "Dec 5–8", or "Nov 30 – Dec 2" across two months.
 */
export function eventDayLabel(event: { date: Date; endDate?: Date }): string {
  const { date, endDate } = event;
  if (!endDate || isSameDay(date, endDate)) return format(date, 'EEE, MMM d');
  if (isSameMonth(date, endDate)) return `${format(date, 'MMM d')}–${format(endDate, 'd')}`;
  return `${format(date, 'MMM d')} – ${format(endDate, 'MMM d')}`;
}
