import { describe, expect, it } from 'vitest';
import { INVITE_TEXT, inviteUrl } from '@/lib/inviteToSync';

describe('invite to SYNC', () => {
  it('links to the home page of the current address', () => {
    expect(inviteUrl('https://sync-meetup.vercel.app')).toBe('https://sync-meetup.vercel.app/');
    expect(inviteUrl('https://sync-meetup.vercel.app/')).toBe('https://sync-meetup.vercel.app/');
  });

  it('keeps the house style: no exclamation marks, SYNC in capitals', () => {
    expect(INVITE_TEXT).not.toContain('!');
    expect(INVITE_TEXT).toContain('SYNC');
  });
});
