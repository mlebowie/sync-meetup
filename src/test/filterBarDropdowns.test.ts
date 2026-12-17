import { describe, it, expect } from 'vitest';
import { DEFAULT_FEED_FILTERS, applyFeedFilters, interestScope, timeRange } from '@/lib/feedFilters';
import { interestsPillLabel, tickedInterests, toggleInterestFilter } from '@/components/HomeFilterBar';
import { Event } from '@/types/event';

const mine = ['sports', 'dance'];

describe('interests dropdown', () => {
  it('starts with the onboarding interests ticked', () => {
    expect(tickedInterests(DEFAULT_FEED_FILTERS, mine)).toEqual(mine);
    expect(interestsPillLabel(DEFAULT_FEED_FILTERS)).toBe('My interests');
  });
  it('ticking another narrows to the chosen set; back to the profile set is My interests again', () => {
    const added = toggleInterestFilter(DEFAULT_FEED_FILTERS, mine, 'games');
    expect(added.interests).toEqual(['sports', 'dance', 'games']);
    expect(interestsPillLabel(added)).toBe('Interests (3)');
    expect(toggleInterestFilter(added, mine, 'games').interests).toEqual([]);
  });
  it('Reset clears every tick and shows events of all interests', () => {
    const reset = { ...DEFAULT_FEED_FILTERS, anyInterest: true };
    expect(tickedInterests(reset, mine)).toEqual([]);
    expect(interestScope(reset, mine)).toEqual([]);
    expect(interestsPillLabel(reset)).toBe('All interests');
    expect(toggleInterestFilter(reset, mine, 'games').interests).toEqual(['games']);
  });
});

describe('when and vibe', () => {
  const now = Date.parse('2026-12-17T12:00:00Z');
  it('today ends at Porto midnight; next month is all of January', () => {
    expect(timeRange('today', now)[1]).toBe(Date.parse('2026-12-18T00:00:00Z'));
    expect(timeRange('next-month', now)).toEqual([Date.parse('2027-01-01T00:00:00Z'), Date.parse('2027-02-01T00:00:00Z')]);
    expect(timeRange('month', now)[1]).toBe(Date.parse('2027-01-01T00:00:00Z'));
  });
  it('filters by vibe', () => {
    const ev = (id: string, vibe: string) =>
      ({ id, title: id, category: 'Sports', tags: [], vibe, date: new Date(now + 3600_000) }) as unknown as Event;
    const out = applyFeedFilters([ev('a', 'chill'), ev('b', 'lively')], { ...DEFAULT_FEED_FILTERS, anyInterest: true, vibes: ['chill'] }, []);
    expect(out.map(e => e.id)).toEqual(['a']);
  });
});
