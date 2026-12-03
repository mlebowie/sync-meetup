import { describe, expect, it } from 'vitest';
import { platformName, platformWaitlist } from '@/lib/waitlist';

describe('platform waitlist', () => {
  it('names the platform from the link', () => {
    expect(platformName('https://www.meetup.com/x/events/1/')).toBe('Meetup');
    expect(platformName('https://www.eventbrite.pt/e/x-1')).toBe('Eventbrite');
    expect(platformName('https://luma.com/abc')).toBe('Lu.ma');
    expect(platformName('https://fisga.space/en/agenda/x')).toBe('the event page');
  });
  it('links only when the platform keeps a waitlist', () => {
    expect(platformWaitlist({ platformWaitlist: false, sourceUrl: 'https://lu.ma/a' })).toBeNull();
    expect(platformWaitlist({ platformWaitlist: true, sourceUrl: 'https://lu.ma/a' })).toEqual({ url: 'https://lu.ma/a', platform: 'Lu.ma' });
    expect(platformWaitlist({ platformWaitlist: true, registerUrl: 'https://www.meetup.com/g/events/2/', sourceUrl: 'https://lu.ma/a' })?.platform).toBe('Meetup');
  });
});
