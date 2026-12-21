import { supabase } from '@/integrations/supabase/client';

/**
 * Post-event onboarding (migration 20261221140000_checkin_onboarding).
 * People who sign up at a live check-in skip the full onboarding. The first time they open SYNC
 * after that event ends, they see a short tour at /welcome: how SYNC works, their interests, the
 * profile details still missing, and a way back to tag the people they met.
 */

export interface CheckinOnboardingEvent {
  eventId: string;
  checkinCode: string;
  title: string;
  organizerName: string | null;
  venueName: string | null;
  startsAt: Date;
  endedAt: Date;
  tagUntil: Date;
  checkedInCount: number;
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;

const SNOOZE_KEY = 'sync.checkinOnboardingSnooze.v1';
/** "Later" hides the tour until the next day's visit. */
export const SNOOZE_MS = 20 * 60 * 60 * 1000;

export async function fetchPendingCheckinOnboarding(): Promise<CheckinOnboardingEvent | null> {
  const { data, error } = await supabase.rpc('pending_checkin_onboarding');
  if (error || !data?.length) return null;
  const r = data[0];
  return {
    eventId: r.event_id,
    checkinCode: r.checkin_code,
    title: r.title,
    organizerName: r.organizer_name,
    venueName: r.venue_name,
    startsAt: new Date(r.starts_at),
    endedAt: new Date(r.ended_at),
    tagUntil: new Date(r.tag_until),
    checkedInCount: r.checked_in_count,
  };
}

/** Marks the tour done for the signed-in member, so it never shows again on any device. */
export async function finishCheckinOnboarding(): Promise<void> {
  const { error } = await supabase.rpc('finish_checkin_onboarding');
  if (error) console.warn('[checkin onboarding] could not save', error.message);
  clearSnooze();
}

export function snoozeCheckinOnboarding(storage: Storage = window.localStorage, now = Date.now()) {
  try {
    storage.setItem(SNOOZE_KEY, String(now));
  } catch {
    /* storage unavailable */
  }
}

export function isCheckinOnboardingSnoozed(storage: Storage = window.localStorage, now = Date.now()): boolean {
  try {
    const at = Number(storage.getItem(SNOOZE_KEY));
    return Number.isFinite(at) && at > 0 && now - at < SNOOZE_MS;
  } catch {
    return false;
  }
}

function clearSnooze(storage: Storage = window.localStorage) {
  try {
    storage.removeItem(SNOOZE_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** Whole hours left to tag people from the event, or 0 once the window has closed. */
export function hoursLeftToTag(tagUntil: Date, now = Date.now()): number {
  return Math.max(0, Math.floor((tagUntil.getTime() - now) / (60 * 60 * 1000)));
}

/** "Yesterday · 19:30", "Saturday · 10:00" or "12 Dec · 19:30", in Porto time. */
export function whenLabel(startsAt: Date, now = new Date()): string {
  const tz = 'Europe/Lisbon';
  const dayKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: tz });
  const time = startsAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz });
  const days = Math.round((Date.parse(dayKey(now)) - Date.parse(dayKey(startsAt))) / 86_400_000);
  let day: string;
  if (days === 0) day = 'Today';
  else if (days === 1) day = 'Yesterday';
  else if (days > 1 && days < 7) day = startsAt.toLocaleDateString('en-GB', { weekday: 'long', timeZone: tz });
  else day = startsAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: tz });
  return `${day} · ${time}`;
}

/** Which profile details the tour still needs to ask for. */
export function missingDetails(profile: { photo?: string; nationality?: string; neighborhood?: string }) {
  return {
    photo: !profile.photo,
    nationality: !(profile.nationality ?? '').trim(),
    neighborhood: !(profile.neighborhood ?? '').trim(),
  };
}
