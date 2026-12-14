import { describe, expect, it } from 'vitest';
import { buildTicketReminderEmail, eventWhen } from '../../supabase/functions/send-tag-reminders/email';

const base = {
  first_name: 'Ana',
  event_id: '8ad43fcb-1636-48e8-81cb-8a30c8cda12d',
  event_title: 'Fado night',
  starts_at: '2026-12-19T19:30:00Z',
  unsubscribe_token: '11111111-2222-3333-4444-555555555555',
};
const opts = { appUrl: 'https://sync-meetup.app', unsubscribeUrl: 'https://sync-meetup.app/unsubscribe?token=x' };

describe('ticket reminder email', () => {
  it('asks them to mark themselves as going, with a link back to the event', () => {
    const m = buildTicketReminderEmail(base, opts);
    expect(m.subject).toBe('Going to Fado night? See who else is');
    expect(m.text).toContain('Hi Ana,');
    expect(m.text).toContain('You checked out tickets for Fado night (Sat 19 Dec, 19:30) from SYNC.');
    expect(m.text).toContain("I'm going: https://sync-meetup.app/?ticket=8ad43fcb-1636-48e8-81cb-8a30c8cda12d");
    expect(m.text).toContain('Stop reminder emails: https://sync-meetup.app/unsubscribe?token=x');
  });

  it('shows the time in Porto time', () => {
    expect(eventWhen('2026-07-04T18:00:00Z')).toBe('Sat 4 Jul, 19:00');
  });

  it('follows the copy rules and escapes event titles in HTML', () => {
    const m = buildTicketReminderEmail({ ...base, first_name: null, event_title: 'Wine & <b>jazz</b>' }, opts);
    expect(m.text.startsWith('Hi,')).toBe(true);
    expect(m.html).toContain('Wine &amp; &lt;b&gt;jazz&lt;/b&gt;');
    for (const copy of [m.subject, m.text]) expect(copy).not.toMatch(/!|—/);
  });
});
