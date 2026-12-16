import { describe, expect, it } from 'vitest';
import { buildTagPush, namesLine } from '../../supabase/functions/send-tag-reminders/push';
import { keyBytes, VAPID_PUBLIC_KEY } from '@/lib/push';

const now = Date.UTC(2026, 11, 15, 12);
const base = {
  event_id: '8ad43fcb-1636-48e8-81cb-8a30c8cda12d',
  event_title: 'Quiz night',
  closes_at: new Date(now + 50 * 3_600_000).toISOString(),
};

describe('after-event push notification', () => {
  it('names who checked in for a member who confirmed', () => {
    const p = buildTagPush({ ...base, kind: 'first', confirmed: true, checked_in: 5, names: ['Ana', 'Rui', 'Mia', 'Zé', 'Leo'] }, { now });
    expect(p.title).toBe('Who did you click with at Quiz night?');
    expect(p.body).toBe("Ana, Rui and 3 others checked in. Rate it and tag up to 3 people you'd like to see again.");
    expect(p.url).toBe(`/?tag=${base.event_id}`);
  });

  it('only counts them for a member who has not confirmed', () => {
    const p = buildTagPush({ ...base, kind: 'first', confirmed: false, checked_in: 1, names: [] }, { now });
    expect(p.body).toBe("1 person checked in. Rate it and tag up to 3 people you'd like to see again.");
  });

  it('last chance says how long is left', () => {
    const p = buildTagPush({ ...base, kind: 'last', confirmed: true, checked_in: 0, names: [], closes_at: new Date(now + 5.5 * 3_600_000).toISOString() }, { now });
    expect(p.title).toBe('Last chance to tag people from Quiz night');
    expect(p.body).toContain('Tagging closes in 5 hours.');
  });

  it('follows the copy rules', () => {
    for (const p of [
      buildTagPush({ ...base, kind: 'first', confirmed: true, checked_in: 2, names: ['Ana', 'Rui'] }, { now }),
      buildTagPush({ ...base, kind: 'last', confirmed: false, checked_in: 0, names: [] }, { now }),
    ]) expect(p.title + p.body).not.toMatch(/!|—/);
    expect(namesLine(['Ana'])).toBe('Ana');
    expect(namesLine(['Ana', 'Rui'])).toBe('Ana and Rui');
    expect(namesLine(['Ana', 'Rui', 'Mia'])).toBe('Ana, Rui and 1 other');
  });

  it('public key is a valid uncompressed P-256 key', () => {
    const bytes = keyBytes(VAPID_PUBLIC_KEY);
    expect(bytes.length).toBe(65);
    expect(bytes[0]).toBe(4);
  });
});

describe('message push', () => {
  it('names the sender, never says what the message says, and opens the chat', async () => {
    const { buildMessagePush } = await import('../../supabase/functions/send-tag-reminders/push');
    const p = buildMessagePush({ sender_id: 'abc', sender_first_name: 'Ana' });
    expect(p.title).toBe('Ana sent you a message');
    expect(p.body).toBe('Tap to read and reply.');
    expect(p.url).toBe('/?messages=1&with=abc');
    expect(buildMessagePush({ sender_id: 'x', sender_first_name: null }).title).toBe('A connection sent you a message');
  });
});

describe('event reminder pushes', () => {
  it('24 hours before: day, time and place, opening the event', async () => {
    const { buildEventReminderPush } = await import('../../supabase/functions/send-tag-reminders/push');
    const p = buildEventReminderPush({ event_id: 'e1', kind: 'day', title: 'Sunset Run', starts_label: '19:00', day_label: 'Tomorrow', place: 'Parque da Cidade' });
    expect(p).toEqual({ title: 'Tomorrow: Sunset Run', body: 'Starts at 19:00 at Parque da Cidade.', url: '/?event=e1' });
  });
  it('an hour before: start time, and check-in', async () => {
    const { buildEventReminderPush } = await import('../../supabase/functions/send-tag-reminders/push');
    const p = buildEventReminderPush({ event_id: 'e1', kind: 'hour', title: 'Sunset Run', starts_label: '19:00', day_label: 'Today', place: null });
    expect(p.title).toBe('Sunset Run starts at 19:00');
    expect(p.body).toBe('See you there. Check in on SYNC when you arrive.');
  });
});
