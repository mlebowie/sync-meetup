import { describe, it, expect } from 'vitest';
import { isPopular } from '@/lib/popular';
import { Event } from '@/types/event';

const ev = (p: Partial<Event>) => ({ live: true, source: 'meetup', currentParticipants: 0, ...p }) as Event;

describe('Popular & Trending: only events people are really signing up for', () => {
  it('includes sold-out events from any site', () => {
    expect(isPopular(ev({ source: 'eventbrite', soldOut: true }))).toBe(true);
  });
  it('includes Meetup and Lu.ma events with at least 8 going', () => {
    expect(isPopular(ev({ currentParticipants: 8 }))).toBe(true);
    expect(isPopular(ev({ source: 'luma', currentParticipants: 9 }))).toBe(true);
    expect(isPopular(ev({ currentParticipants: 7 }))).toBe(false);
  });
  it('ignores Eventbrite counts, which are not real sign-ups', () => {
    expect(isPopular(ev({ source: 'eventbrite', currentParticipants: 11400 }))).toBe(false);
  });
});
