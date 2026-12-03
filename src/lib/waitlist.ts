import type { Event } from '@/types/event';

/** Where to join the waitlist when an event is full and its own platform keeps one. */
export interface PlatformWaitlist {
  url: string;
  /** "Meetup", "Eventbrite", "Lu.ma", or "the event page". */
  platform: string;
}

export function platformName(url: string): string {
  let host = '';
  try {
    host = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'the event page';
  }
  if (/(^|\.)meetup\.com$/.test(host)) return 'Meetup';
  if (/(^|\.)eventbrite\./.test(host)) return 'Eventbrite';
  if (/(^|\.)(lu\.ma|luma\.com)$/.test(host)) return 'Lu.ma';
  return 'the event page';
}

/**
 * SYNC sells no tickets in the MVP, so a full event shows "Event Full". When the
 * event's own platform runs a waitlist (the curator's `platform-waitlist` tag),
 * this is the link to it.
 */
export function platformWaitlist(event: Pick<Event, 'platformWaitlist' | 'registerUrl' | 'sourceUrl'>): PlatformWaitlist | null {
  if (!event.platformWaitlist) return null;
  const url = event.registerUrl || event.sourceUrl;
  if (!url || !/^https?:\/\//.test(url)) return null;
  return { url, platform: platformName(url) };
}
