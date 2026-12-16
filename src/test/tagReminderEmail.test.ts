import { describe, expect, it } from 'vitest';
import { buildReminderEmail, timeLeft } from '../../supabase/functions/send-tag-reminders/email';

const now = Date.UTC(2026, 11, 4, 11);
const base = {
  first_name: 'Ana',
  event_id: '8ad43fcb-1636-48e8-81cb-8a30c8cda12d',
  event_title: 'Quiz night',
  closes_at: new Date(now + 50 * 3_600_000).toISOString(),
  unsubscribe_token: '11111111-2222-3333-4444-555555555555',
};
const opts = { appUrl: 'https://sync-meetup.app', unsubscribeUrl: 'https://sync-meetup.app/unsubscribe?token=x', now };

describe('tag reminder email', () => {
  it('first reminder: question subject, link to tag, unsubscribe line', () => {
    const m = buildReminderEmail({ ...base, kind: 'first' }, opts);
    expect(m.subject).toBe('Who did you click with at Quiz night?');
    expect(m.text).toContain('Hi Ana,');
    expect(m.text).toContain('Tagging is open for 2 days.');
    expect(m.text).toContain('https://sync-meetup.app/?tag=8ad43fcb-1636-48e8-81cb-8a30c8cda12d');
    expect(m.text).toContain('Stop reminder emails: https://sync-meetup.app/unsubscribe?token=x');
  });

  it('last reminder says when tagging closes', () => {
    const m = buildReminderEmail({ ...base, kind: 'last', closes_at: new Date(now + 5.5 * 3_600_000).toISOString() }, opts);
    expect(m.subject).toBe('Last chance to tag people from Quiz night');
    expect(m.text).toContain('Tagging for Quiz night closes in 5 hours.');
  });

  it('follows the copy rules and escapes event titles in HTML', () => {
    const m = buildReminderEmail({ ...base, kind: 'first', first_name: null, event_title: 'Wine & <b>jazz</b>' }, opts);
    expect(m.text.startsWith('Hi,')).toBe(true);
    expect(m.html).toContain('Wine &amp; &lt;b&gt;jazz&lt;/b&gt;');
    for (const copy of [m.subject, m.text]) {
      expect(copy).not.toMatch(/!|—/);
    }
  });

  it('time left', () => {
    expect(timeLeft(new Date(now + 0.5 * 3_600_000), now)).toBe('less than an hour');
    expect(timeLeft(new Date(now + 1.5 * 3_600_000), now)).toBe('1 hour');
    expect(timeLeft(new Date(now + 30 * 3_600_000), now)).toBe('1 day');
  });
});

describe('tag reminder email: who was there', () => {
  const people = [
    { first_name: 'Rui', photo: 'https://example.com/rui.jpg' },
    { first_name: 'Mia', photo: null },
  ];

  it('names the people who checked in for a member who confirmed', () => {
    const m = buildReminderEmail({ ...base, kind: 'first', confirmed: true, checked_in: 2, attendees: people }, opts);
    expect(m.text).toContain('Who was there: Rui, Mia');
    expect(m.html).toContain('Who was there');
    expect(m.html).toContain('src="https://example.com/rui.jpg"');
    expect(m.html).toContain('>M</div>');
  });

  it('only counts them for a member who has not confirmed yet', () => {
    const m = buildReminderEmail({ ...base, kind: 'first', confirmed: false, checked_in: 5, attendees: [] }, opts);
    expect(m.text).toContain('5 people checked in. Confirm you went in SYNC to see who was there and tag them.');
    expect(m.text).not.toContain('Who was there:');
  });

  it('counts the rest after 12 names and escapes names', () => {
    const many = Array.from({ length: 15 }, (_, i) => ({ first_name: i === 0 ? '<b>Zé</b>' : `P${i}`, photo: null }));
    const m = buildReminderEmail({ ...base, kind: 'last', confirmed: true, checked_in: 15, attendees: many }, opts);
    expect(m.text).toContain('and 3 more');
    expect(m.html).toContain('and 3 more');
    expect(m.html).not.toContain('<b>Zé</b>');
  });

  it('says nothing about others when nobody else checked in', () => {
    const m = buildReminderEmail({ ...base, kind: 'first', confirmed: true, checked_in: 0, attendees: [] }, opts);
    expect(m.text).not.toMatch(/checked in|Who was there/);
  });
});
