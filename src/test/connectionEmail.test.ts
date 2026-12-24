import { describe, expect, it } from 'vitest';
import { buildConnectionEmail } from '../../supabase/functions/send-tag-reminders/email';
import { conversationPrompts } from '@/lib/connectionPrompts';

const base = {
  first_name: 'Rui',
  connection_id: 'c1',
  other_id: '8ad43fcb-1636-48e8-81cb-8a30c8cda12d',
  other_first_name: 'Ana',
  event_title: 'Quiz night',
  unsubscribe_token: '11111111-2222-3333-4444-555555555555',
};
const opts = { appUrl: 'https://sync-meetup.app', unsubscribeUrl: 'https://sync-meetup.app/unsubscribe?token=x' };
const chat = 'https://sync-meetup.app/?messages=1&with=8ad43fcb-1636-48e8-81cb-8a30c8cda12d&met=Quiz%20night';

describe('connection emails', () => {
  it('tagged back: names the person and the event, opens the chat with them', () => {
    const m = buildConnectionEmail({ ...base, kind: 'tagged_back' }, opts);
    expect(m.subject).toBe('You and Ana tagged each other');
    expect(m.text).toContain('Hi Rui,');
    expect(m.text).toContain('You and Ana both tagged each other after Quiz night, so your private chat on SYNC is open.');
    expect(m.text).toContain(`Message Ana: ${chat}`);
    expect(m.text).toContain('Stop reminder emails: https://sync-meetup.app/unsubscribe?token=x');
  });

  it('unread message: says who wrote, never what they wrote', () => {
    const m = buildConnectionEmail({ ...base, kind: 'unread' }, opts);
    expect(m.subject).toBe('Ana sent you a message');
    expect(m.text).toContain('Ana sent you a message on SYNC.');
    expect(m.text).toContain(`Read message: ${chat}`);
  });

  it('quiet: nudges after two silent days with the same ideas as the chat', () => {
    const m = buildConnectionEmail({ ...base, kind: 'quiet', event_category: 'Social networking' }, opts);
    expect(m.subject).toBe('Still time to say hello to Ana');
    expect(m.text).toContain('You and Ana tagged each other after Quiz night, but neither of you has written yet.');
    const p = conversationPrompts({ firstName: 'Ana', eventTitle: 'Quiz night', category: 'Social networking' });
    for (const idea of [...p.hello, p.plan]) expect(m.text).toContain(`- ${idea}`);
    expect(m.text).toContain('- Hi Ana, great to meet you at Quiz night.');
    expect(m.text).toContain("- What's your favourite game at the moment?");
    expect(m.text).toContain(`Message Ana: ${chat}`);
  });

  it('quiet: copes with a missing name or event', () => {
    const m = buildConnectionEmail({ ...base, kind: 'quiet', other_first_name: null, event_title: null }, opts);
    expect(m.subject).toBe('Still time to say hello');
    expect(m.text).toContain('You and them tagged each other, but neither of you has written yet.');
    expect(m.text).toContain('- Hi there, great to meet you.');
    expect(m.text).toContain('Open your chat: ');
  });

  it('no reply: reminds the person written to, with the chat ideas, never the message', () => {
    const m = buildConnectionEmail({ ...base, kind: 'no_reply', event_category: 'Social networking' }, opts);
    expect(m.subject).toBe('Ana is waiting for your reply');
    expect(m.text).toContain("Ana sent you a message on SYNC a few days ago and hasn't heard back yet.");
    const p = conversationPrompts({ firstName: 'Ana', eventTitle: 'Quiz night', category: 'Social networking' });
    for (const idea of [...p.hello, p.plan]) expect(m.text).toContain(`- ${idea}`);
    expect(m.text).toContain(`Reply to Ana: ${chat}`);
  });

  it('no reply mid-conversation: suggests a plan this week, not a first hello', () => {
    const n = { ...base, kind: 'no_reply' as const, event_category: 'Games', both_wrote: true };
    const m = buildConnectionEmail(
      { ...n, plan_event_title: 'Board games night!', plan_event_at: '2027-01-08T19:00:00Z' }, opts);
    expect(m.subject).toBe('Ana is waiting for your reply');
    expect(m.text).toContain('make a plan this week');
    expect(m.text).toContain('- Up for a rematch this week?');
    expect(m.text).toContain("- Want to go to Board games night together? It's on Friday 8 Jan.");
    expect(m.text).not.toContain('great to meet you');
    // And one from the interests they share, without saying which.
    const both = buildConnectionEmail({
      ...n, plan_event_title: 'Board games night!', plan_event_at: '2027-01-08T19:00:00Z',
      shared_event_title: 'Salsa social', shared_event_at: '2027-01-09T20:00:00Z',
    }, opts).text;
    expect(both).toContain('- Want to go to Board games night together?');
    expect(both).toContain("- Want to go to Salsa social together? It's on Saturday 9 Jan.");
    // No event to suggest: the simple plan on its own.
    expect(buildConnectionEmail(n, opts).text).not.toContain('Want to go to');
  });

  it('copes with a missing name or event', () => {
    const m = buildConnectionEmail({ ...base, kind: 'tagged_back', first_name: null, other_first_name: null, event_title: null }, opts);
    expect(m.subject).toBe('You and Someone you met tagged each other');
    expect(m.text).toContain('Hi,');
    expect(m.text).not.toContain('&met=');
  });

  it('follows the copy rules and escapes names in HTML', () => {
    for (const kind of ['tagged_back', 'unread', 'quiet', 'no_reply'] as const) {
      const m = buildConnectionEmail({ ...base, kind, other_first_name: 'Ana <b>' }, opts);
      expect(m.html).toContain('Ana &lt;b&gt;');
      expect(m.html).not.toContain('<b>');
      for (const s of [m.subject, m.text]) {
        expect(s).not.toMatch(/!/);
        expect(s).not.toMatch(/—/);
      }
    }
  });
});
