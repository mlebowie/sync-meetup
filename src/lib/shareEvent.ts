import { format } from 'date-fns';
import { Event } from '@/types/event';
import { startTime24 } from '@/lib/startTime';

type Toast = (opts: { title: string; description?: string }) => unknown;

type ShareableEvent = Pick<Event, 'id' | 'title' | 'date' | 'time' | 'location'>;

/**
 * The caption sent with a shared event, so chat apps such as WhatsApp show what the
 * event is and not just the SYNC link: "Found this on SYNC: Sunset Run · Sat 13 Dec · 18:00 · Foz".
 */
export function shareEventText(event: ShareableEvent): string {
  const parts = [event.title];
  if (event.date) parts.push(format(event.date, 'EEE d MMM'));
  const time = startTime24(event.time);
  if (time) parts.push(time);
  if (event.location) parts.push(event.location);
  return `Found this on SYNC: ${parts.join(' · ')}`;
}

/** The event's own link: opens its details for whoever follows it (SharedEventOpener). */
export const eventLink = (id: string) => `${window.location.origin}/?event=${encodeURIComponent(id)}`;

/** Opens the native share sheet, or copies the caption and a deep link to the event and confirms with a toast. */
export async function shareEvent(event: ShareableEvent, toast: Toast) {
  const url = eventLink(event.id);
  const text = shareEventText(event);
  try {
    if (navigator.share) {
      await navigator.share({ title: event.title, text, url });
      return;
    }
    await navigator.clipboard.writeText(`${text} ${url}`);
    toast({ title: 'Link copied', description: 'Share it with a friend.' });
  } catch {
    /* share sheet dismissed */
  }
}
