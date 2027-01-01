import { useMemo, useSyncExternalStore } from 'react';
import { Event } from '@/types/event';

/** Where tickets are bought: the organiser's registration link, else the listing. */
export const ticketUrl = (event: Pick<Event, 'registerUrl' | 'sourceUrl'>) =>
  event.registerUrl || event.sourceUrl || undefined;

/**
 * Other pages listing the same event. Once the curator sets the organiser's own
 * link, Agenda Porto pages are left out: they are listings, not where people sign up.
 */
export const alsoOnLinks = (event: Pick<Event, 'registerUrl' | 'alsoOn'>): string[] =>
  (event.alsoOn ?? []).filter(
    (url) => url !== event.registerUrl && !(event.registerUrl && /^https?:\/\/(www\.)?agenda-porto\.pt(\/|$)/.test(url)),
  );

/** "Eventbrite", "Meetup", "Lu.ma" or the site's host name. */
export function siteName(url: string | undefined): string {
  if (!url) return 'the organiser\'s site';
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    if (host.includes('meetup')) return 'Meetup';
    if (host.includes('eventbrite')) return 'Eventbrite';
    if (host.includes('lu.ma') || host.includes('luma')) return 'Lu.ma';
    if (host.includes('fever')) return 'Fever';
    return host;
  } catch {
    return 'the organiser\'s site';
  }
}

// Events whose ticket site the person opened from SYNC, so the card can ask
// "Got your ticket?" when they come back. Kept per browser.
const KEY = 'sync.ticketPending.v1';

function read(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function write(ids: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    /* storage unavailable */
  }
}

// Everyone showing a card listens here, so every copy of the same event on the
// page (feed, carousel, "Happening soon"...) updates together, not only the card
// that was clicked.
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1 && typeof window !== 'undefined') {
    // Coming back from the ticket site: re-read when the SYNC tab is visible or
    // focused again, when the page is restored from the back/forward cache, and
    // when another SYNC tab changes the list.
    window.addEventListener('focus', notify);
    window.addEventListener('pageshow', notify);
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisible);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof window !== 'undefined') {
      window.removeEventListener('focus', notify);
      window.removeEventListener('pageshow', notify);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisible);
    }
  };
}

function onStorage(e: StorageEvent) {
  if (e.key === null || e.key === KEY) notify();
}

function onVisible() {
  if (document.visibilityState === 'visible') notify();
}

export const isTicketPending = (eventId: string) => read().includes(eventId);
export const setTicketPending = (eventId: string, pending: boolean) => {
  const ids = read().filter((id) => id !== eventId);
  write(pending ? [...ids, eventId] : ids);
  notify();
};

/** Live "opened the ticket site, not yet marked as going" flag for one event. */
export function useTicketPending(eventId: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => isTicketPending(eventId),
    () => false,
  );
}

/**
 * Every event whose ticket site the person opened and hasn't answered yet,
 * most recent first. Kept across reloads, so Home can bring them back to the top.
 */
export function useTicketPendingIds(): string[] {
  // A string snapshot, so React sees no change unless the list really changed.
  const joined = useSyncExternalStore(
    subscribe,
    () => read().join('\n'),
    () => '',
  );
  return useMemo(() => (joined ? joined.split('\n').reverse() : []), [joined]);
}
