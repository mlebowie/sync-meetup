import { supabase } from '@/integrations/supabase/client';

/**
 * Live check-in at an event (migration 20261209160000_live_event_checkin).
 * The link /checkin/<code> is printed as a QR code at the venue or shared in the group chat.
 */

export interface CheckinEvent {
  eventId: string;
  title: string;
  startsAt: Date;
  endsAt: Date | null;
  venueName: string | null;
  location: string | null;
  organizerName: string | null;
  imageUrl: string | null;
  opensAt: Date;
  closesAt: Date;
  isOpen: boolean;
  checkedInCount: number;
  meCheckedIn: boolean;
}

export const CODE_PATTERN = /^[a-z0-9-]{6,40}$/;

export const cleanCode = (raw: string | undefined | null): string | null => {
  const code = (raw ?? '').trim().toLowerCase();
  return CODE_PATTERN.test(code) ? code : null;
};

export async function fetchCheckinEvent(code: string): Promise<CheckinEvent | null> {
  const { data, error } = await supabase.rpc('checkin_event', { p_code: code });
  if (error || !data?.length) return null;
  const r = data[0];
  return {
    eventId: r.event_id,
    title: r.title,
    startsAt: new Date(r.starts_at),
    endsAt: r.ends_at ? new Date(r.ends_at) : null,
    venueName: r.venue_name,
    location: r.location,
    organizerName: r.organizer_name,
    imageUrl: r.image_url,
    opensAt: new Date(r.opens_at),
    closesAt: new Date(r.closes_at),
    isOpen: r.is_open,
    checkedInCount: r.checked_in_count,
    meCheckedIn: r.me_checked_in,
  };
}

/** Checks the signed-in member in. Returns an error message, or null when it worked. */
export async function checkIn(code: string): Promise<string | null> {
  const { error } = await supabase.rpc('check_in', { p_code: code });
  return error ? error.message : null;
}

/** Admin only: the event's check-in code, created the first time. */
export async function ensureCheckinCode(eventId: string): Promise<{ code: string | null; error: string | null }> {
  const { data, error } = await supabase.rpc('ensure_checkin_code', { p_event_id: eventId });
  return { code: data ?? null, error: error?.message ?? null };
}

/** The link people open: /checkin/<code>, with ?ref= so sign-ups are credited to the partner. */
export function checkinUrl(origin: string, code: string, ref?: string | null): string {
  const cleanRef = (ref ?? '').trim();
  const query = /^[A-Za-z0-9._-]{1,100}$/.test(cleanRef) ? `?ref=${cleanRef}` : '';
  return `${origin.replace(/\/$/, '')}/checkin/${code}${query}`;
}

const lisbonTime = (d: Date) =>
  d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Lisbon' });

const lisbonDay = (d: Date) =>
  d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Lisbon' });

export const formatDay = lisbonDay;
export const formatTime = lisbonTime;

/** The line under the button: when check-in opens or closes, in Porto time. */
export function windowLabel(ev: Pick<CheckinEvent, 'opensAt' | 'closesAt'>, now = new Date()): string {
  if (now < ev.opensAt) return `Check-in opens ${lisbonDay(ev.opensAt)} at ${lisbonTime(ev.opensAt)}`;
  if (now > ev.closesAt) return 'Check-in for this event has closed';
  return `Check-in open until ${lisbonTime(ev.closesAt)}`;
}

/** "Founders Run Club" -> "founders-run-club": the default ?ref= for sign-ups from this event. */
export const refFromOrganizer = (name: string | null | undefined): string =>
  (name ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'checkin';

export interface MyCheckin {
  eventId: string;
  title: string;
  venueName: string | null;
  startsAt: Date;
  code: string;
  /** Connecting stays open until 72 hours after the event ends. */
  connectUntil: Date;
}

/** Effective end, as in the database: no end time = 3 hours after the start. */
const effectiveEnd = (startsAt: Date, endsAt: Date | null) => endsAt ?? new Date(startsAt.getTime() + 3 * 3600_000);

/**
 * Events the member checked in at (confirmed attendance) that have a check-in code and whose
 * 72-hour connect window is still open, newest first. Shown on the calendar so they can go back to
 * "Who's here".
 */
export async function fetchMyCheckins(confirmedEventIds: string[], now = new Date()): Promise<MyCheckin[]> {
  if (!confirmedEventIds.length) return [];
  const { data, error } = await supabase
    .from('events')
    .select('id, title, venue_name, starts_at, ends_at, checkin_code')
    .in('id', confirmedEventIds.slice(0, 200))
    .not('checkin_code', 'is', null);
  if (error || !data) return [];
  return data
    .map((r) => {
      const startsAt = new Date(r.starts_at);
      const end = effectiveEnd(startsAt, r.ends_at ? new Date(r.ends_at) : null);
      return {
        eventId: r.id,
        title: r.title,
        venueName: r.venue_name,
        startsAt,
        code: r.checkin_code as string,
        connectUntil: new Date(end.getTime() + 72 * 3600_000),
      };
    })
    .filter((c) => c.startsAt.getTime() - 3600_000 <= now.getTime() && now < c.connectUntil)
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime());
}

// ── After the event: ask everyone who checked in to review it and tag each other ──────────────

/** When the host can send it: from the event's end until 71 hours later (tagging closes at 72). */
export function notifyWindow(ev: Pick<CheckinEvent, 'startsAt' | 'endsAt'>, now = new Date()) {
  const end = effectiveEnd(ev.startsAt, ev.endsAt);
  const until = new Date(end.getTime() + 71 * 3600_000);
  return { from: end, until, open: now >= end && now < until, tooEarly: now < end };
}

/** The bell and push message each checked-in member gets (same words as notify_checked_in()). */
export const reviewMessage = (title: string) => ({
  title: `How was ${title.slice(0, 131)}?`,
  body: 'Rate the event and tag the people you met, so you can find each other again.',
});

/** Admin only. Returns how many people were notified now (0 if they already were). */
export async function notifyCheckedIn(eventId: string): Promise<{ count: number; error: string | null }> {
  const { data, error } = await supabase.rpc('notify_checked_in', { p_event_id: eventId });
  return { count: data ?? 0, error: error?.message ?? null };
}

/** Admin only: when the host sent it for this event, or null. */
export async function checkedInNotifiedAt(eventId: string): Promise<Date | null> {
  const { data } = await supabase.rpc('checked_in_notified', { p_event_id: eventId });
  return data ? new Date(data) : null;
}
