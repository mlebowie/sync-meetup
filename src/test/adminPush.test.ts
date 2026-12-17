import { describe, it, expect } from 'vitest';
import { fillPreview, matchesMember, toAppPath } from '@/components/AdminPushPanel';
import { fillAdminPush } from '../../supabase/functions/send-tag-reminders/push';

const giulia = { user_id: 'g', name: 'Giulia Vardanega', photo: null, founding_member_no: 46, devices: 1 };

describe('Notify tab', () => {
  it('fills in first name and member number, the same in the preview and on the server', () => {
    const text = 'Hello Founding Member #{member_no}, hi {first_name}!';
    expect(fillPreview(text, giulia)).toBe('Hello Founding Member #46, hi Giulia!');
    expect(fillAdminPush(text, { first_name: 'Giulia', founding_member_no: 46 })).toBe('Hello Founding Member #46, hi Giulia!');
    expect(fillAdminPush('Hi {first_name}.', { first_name: null, founding_member_no: null })).toBe('Hi there.');
  });
  it('finds members by name or founding number', () => {
    expect(matchesMember(giulia, 'giul')).toBe(true);
    expect(matchesMember(giulia, '#46')).toBe(true);
    expect(matchesMember(giulia, '4')).toBe(false);
  });
  it('only opens SYNC pages', () => {
    expect(toAppPath('')).toBe('/');
    expect(toAppPath('/profile')).toBe('/profile');
    expect(toAppPath('https://www.sync-meetup.app/event/abc?x=1')).toBe('/event/abc?x=1');
    expect(toAppPath('https://example.com/')).toBeNull();
  });
});
