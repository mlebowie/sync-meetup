import { describe, expect, it } from 'vitest';
import { fillCampaignEmail } from '../../supabase/functions/send-tag-reminders/email';

const c = {
  subject: 'São Silvestre weekend in Porto',
  html: '<p>Hi {{first_name}},</p><a href="{{unsubscribe_url}}">Stop weekly emails</a>',
  text: 'Hi {{first_name}},\nStop weekly emails: {{unsubscribe_url}}',
};
const url = 'https://sync-meetup.app/unsubscribe?token=t&list=weekly';

describe('scheduled campaign emails', () => {
  it("fills in the member's name and their own unsubscribe link", () => {
    const m = fillCampaignEmail({ ...c, first_name: 'Ana' }, { unsubscribeUrl: url });
    expect(m.subject).toBe('São Silvestre weekend in Porto');
    expect(m.html).toBe('<p>Hi Ana,</p><a href="https://sync-meetup.app/unsubscribe?token=t&amp;list=weekly">Stop weekly emails</a>');
    expect(m.text).toBe(`Hi Ana,\nStop weekly emails: ${url}`);
  });

  it('says "Hi," without a name, and escapes names in the html', () => {
    expect(fillCampaignEmail({ ...c, first_name: ' ' }, { unsubscribeUrl: url }).text.startsWith('Hi,\n')).toBe(true);
    expect(fillCampaignEmail({ ...c, first_name: '<b>Rui' }, { unsubscribeUrl: url }).html).toContain('Hi &lt;b&gt;Rui,');
  });
});
