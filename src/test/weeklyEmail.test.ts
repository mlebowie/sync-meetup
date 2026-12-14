import { describe, expect, it } from 'vitest';
import { buildWeeklyEmail, weeklyWhen } from '../../supabase/functions/send-tag-reminders/email';

const ev = (over: Partial<Parameters<typeof weeklyWhen>[0]> & Record<string, unknown> = {}) => ({
  id: 'e1',
  title: 'Bachata social',
  category: 'Dance',
  starts_at: '2026-12-15T19:00:00Z',
  time_label: '19:00–22:00',
  place: 'Maus Hábitos',
  price_label: 'Free',
  for_you: true,
  ...over,
});
const opts = { appUrl: 'https://sync-meetup.app', unsubscribeUrl: 'https://sync-meetup.app/unsubscribe?token=x&list=weekly' };

describe('weekly "This week in Porto for you" email', () => {
  it('shows the Porto day and the card time', () => {
    expect(weeklyWhen(ev())).toBe('Tue 15 Dec, 19:00–22:00');
    // No label: the start time in Porto (WEST in summer, so 18:30 UTC is 19:30).
    expect(weeklyWhen(ev({ starts_at: '2026-06-02T18:30:00Z', time_label: null }))).toBe('Tue 2 Jun, 19:30');
  });

  it('lists each event with a link to its card, and a weekly unsubscribe link', () => {
    const m = buildWeeklyEmail({
      first_name: 'Rui', week_start: '2026-12-14', unsubscribe_token: 't',
      events: [ev(), ev({ id: 'e2', title: 'Quiz <night>', place: null, price_label: '€5', for_you: false })],
    }, opts);
    expect(m.subject).toBe('This week in Porto for you');
    expect(m.text).toContain('Hi Rui,');
    expect(m.text).toContain('picked from the interests on your profile');
    expect(m.text).toContain('Bachata social\nTue 15 Dec, 19:00–22:00 · Maus Hábitos · Free\nhttps://sync-meetup.app/?event=e1');
    expect(m.text).toContain('https://sync-meetup.app/?event=e2');
    expect(m.text).toContain('Stop weekly emails: https://sync-meetup.app/unsubscribe?token=x&list=weekly');
    expect(m.html).toContain('Quiz &lt;night&gt;');
    expect(m.html).not.toContain('Quiz <night>');
  });

  it('shows each event photo, and a plain tile when there is none or it is not https', () => {
    const m = buildWeeklyEmail({
      first_name: 'Rui', week_start: '2026-12-14', unsubscribe_token: 't',
      events: [
        ev({ image_url: 'https://img.test/a.jpg' }),
        ev({ id: 'e2', image_url: null }),
        ev({ id: 'e3', image_url: 'http://img.test/insecure.jpg' }),
      ],
    }, opts);
    expect(m.html.match(/<img /g)).toHaveLength(1);
    expect(m.html).toContain('<img src="https://img.test/a.jpg" width="96"');
    expect(m.html).not.toContain('insecure');
    expect(m.html.match(/height:54px/g)).toHaveLength(3);
  });

  it('falls back to popular events when nothing matches the interests', () => {
    const m = buildWeeklyEmail({
      first_name: null, week_start: '2026-12-14', unsubscribe_token: 't', events: [ev({ for_you: false })],
    }, opts);
    expect(m.text.startsWith('Hi,')).toBe(true);
    expect(m.text).toContain('that people on SYNC are going to');
  });

  it('keeps to the copy rules', () => {
    const m = buildWeeklyEmail({ first_name: 'Rui', week_start: '2026-12-14', unsubscribe_token: 't', events: [ev()] }, opts);
    expect(m.text).not.toMatch(/!|—/);
  });
});
