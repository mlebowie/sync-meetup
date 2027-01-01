import { describe, it, expect } from 'vitest';
import { DEFAULT_FEED_FILTERS, applyFeedFilters, interestScope, timeRange } from '@/lib/feedFilters';
import { fitToolbar, interestsPillLabel, tickedInterests, toggleInterestFilter } from '@/components/HomeFilterBar';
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

describe('fitting the pills on one line', () => {
  // A stand-in toolbar whose contents shrink with the icon, then with the tighter padding.
  const fit = (room: number) => {
    const el = document.createElement('div');
    Object.defineProperty(el, 'clientWidth', { value: room });
    Object.defineProperty(el, 'scrollWidth', {
      get: () => 340 - (el.dataset.compact === 'true' ? 30 : 0) - (el.dataset.tight === 'true' ? 40 : 0),
    });
    fitToolbar(el);
    return [el.dataset.compact, el.dataset.tight];
  };
  it('uses the filters icon only when the row is too wide, and tighter padding as a last resort', () => {
    expect(fit(358)).toEqual(['false', 'false']);
    expect(fit(328)).toEqual(['true', 'false']);
    expect(fit(288)).toEqual(['true', 'true']);
  });
});
