import { supabase } from '@/integrations/supabase/client';

/**
 * Post-event onboarding (migration 20261221134915_checkin_onboarding).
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

/**
 * Whether Home should show the "finish your profile" banner: they've seen the tour and haven't
 * closed the banner (migration 20261223150000_checkin_profile_nudge). The app also checks that
 * at least one detail is still missing.
 */
export async function fetchProfileNudgeDue(): Promise<boolean> {
  const { data, error } = await supabase.rpc('checkin_profile_nudge');
  return !error && data === true;
}

/** Closes the banner for good, on every device. */
export async function dismissProfileNudge(): Promise<void> {
  const { error } = await supabase.rpc('dismiss_profile_nudge');
  if (error) console.warn('[profile nudge] could not save', error.message);
}

/** "Add your photo, nationality and neighbourhood": the missing details, in words. */
export function missingDetailsLabel(missing: { photo: boolean; nationality: boolean; neighborhood: boolean }): string {
  const parts = [
    missing.photo && 'photo',
    missing.nationality && 'nationality',
    missing.neighborhood && 'neighbourhood',
  ].filter(Boolean) as string[];
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/**
 * Marks the tour done for the signed-in member, so it never shows again on any device.
 * Called when they reach the last step, or tap Later; any missing details are then left to the
 * Home banner.
 */
export async function finishCheckinOnboarding(): Promise<void> {
  const { error } = await supabase.rpc('finish_checkin_onboarding');
  if (error) console.warn('[checkin onboarding] could not save', error.message);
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
