// The after-event push notification's wording. Kept apart from index.ts so it can be tested without Deno.
// Copy rules: UK spelling, sentence case, no exclamation marks, no em dashes, "SYNC" in capitals.
import { timeLeft } from './email.ts';

export interface TagPush {
  event_id: string;
  event_title: string;
  kind: 'first' | 'last';
  closes_at: string;
  /** Whether this member confirmed they went. Only then are the others named. */
  confirmed: boolean;
  /** How many other members confirmed they went. */
  checked_in: number;
  /** First names of the others who confirmed (empty unless `confirmed`). */
  names: string[];
}

/** "Ana", "Ana and Rui", "Ana, Rui and 3 others". */
export const namesLine = (names: string[]): string => {
  if (names.length === 0) return '';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  const rest = names.length - 2;
  return `${names[0]}, ${names[1]} and ${rest} ${rest === 1 ? 'other' : 'others'}`;
};

/** Title, body and the page the notification opens. */
export function buildTagPush(p: TagPush, opts: { now: number }) {
  const url = `/?tag=${encodeURIComponent(p.event_id)}`;
  if (p.kind === 'last') {
    return {
      title: `Last chance to tag people from ${p.event_title}`,
      body: `Tagging closes in ${timeLeft(new Date(p.closes_at), opts.now)}. Rate it and tag anyone you'd like to see again.`,
      url,
    };
  }
  const who = p.confirmed && p.names.length > 0
    ? `${namesLine(p.names)} checked in. `
    : p.checked_in > 0
      ? `${p.checked_in} ${p.checked_in === 1 ? 'person' : 'people'} checked in. `
      : '';
  return {
    title: `Who did you click with at ${p.event_title}?`,
    body: `${who}Rate it and tag up to 3 people you'd like to see again.`,
    url,
  };
}

/** "Ana sent you a message": never what it says. Opens the chat with them. */
export function buildMessagePush(m: { sender_id: string; sender_first_name: string | null }) {
  const who = m.sender_first_name?.trim() || 'A connection';
  return {
    title: `${who} sent you a message`,
    body: 'Tap to read and reply.',
    url: `/?messages=1&with=${encodeURIComponent(m.sender_id)}`,
  };
}

/** "Ana invited you to …". Opens the event. */
export function buildInvitePush(i: { event_id: string; event_title: string; starts_label: string; inviter_first_name: string | null }) {
  const who = i.inviter_first_name?.trim() || 'A connection';
  return {
    title: `${who} invited you to ${i.event_title}`,
    body: `${i.starts_label}. Tap to see the event.`,
    url: `/?event=${encodeURIComponent(i.event_id)}`,
  };
}

export interface EventReminder {
  event_id: string;
  kind: 'day' | 'hour';
  title: string;
  starts_label: string;
  day_label: string;
  place: string | null;
}

/** Before an event you registered for: 24 hours before ("Tomorrow: …") and about an hour before. */
export function buildEventReminderPush(r: EventReminder) {
  const where = r.place ? ` at ${r.place}` : '';
  const url = `/?event=${encodeURIComponent(r.event_id)}`;
  if (r.kind === 'hour') {
    return {
      title: `${r.title} starts at ${r.starts_label}`,
      body: `See you there${where}. Check in on SYNC when you arrive.`,
      url,
    };
  }
  return {
    title: `${r.day_label}: ${r.title}`,
    body: `Starts at ${r.starts_label}${where}.`,
    url,
  };
}

/** Fills {first_name} and {member_no} in a message from the Notify tab on /curate. */
export function fillAdminPush(text: string, m: { first_name: string | null; founding_member_no: number | null }) {
  return text
    .replace(/\{first_name\}/g, m.first_name?.trim() || 'there')
    .replace(/\{member_no\}/g, m.founding_member_no != null ? String(m.founding_member_no) : '')
    .replace(/\s+([,.!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
