import { describe, expect, it } from 'vitest';
import { Event } from '@/types/event';
import {
  DEFAULT_FEED_FILTERS,
  activeFilterCount,
  applyFeedFilters,
  scopeName,
  thinFeedSuggestions,
  RELATED_INTERESTS,
} from '@/lib/feedFilters';

const DAY = 24 * 60 * 60 * 1000;
const ev = (id: string, category: string, extra: Partial<Event> = {}): Event =>
  ({
    id,
    title: id,
    description: '',
    date: new Date(Date.now() + 2 * DAY),
    time: '',
    location: 'Porto',
    imageUrl: '',
    source: 'meetup',
    vibe: 'social',
    groupSize: 'medium',
    maxParticipants: 10,
    currentParticipants: 1,
    participants: [],
    category,
    tags: [],
    ...extra,
  }) as Event;

const events = [
  ev('run', 'Sports'),
  ev('yoga', 'Health & wellness', { womenOnly: true, groupSize: 'small' }),
  ev('comedy', 'Arts & culture', { date: new Date(Date.now() + 20 * DAY) }),
  ev('wine', 'Dining & cooking'),
];
const mine = ['sports', 'health-wellness', 'arts-theatre'];
const ids = (list: Event[]) => list.map(e => e.id);

describe('feed filters', () => {
  it('"My interests" means every interest on the profile', () => {
    expect(ids(applyFeedFilters(events, DEFAULT_FEED_FILTERS, mine))).toEqual(['run', 'yoga', 'comedy']);
    expect(scopeName(DEFAULT_FEED_FILTERS)).toBe('your interests');
  });

  it('a selected interest narrows to that category, even one not on the profile', () => {
    expect(ids(applyFeedFilters(events, { ...DEFAULT_FEED_FILTERS, interests: ['sports'] }, mine))).toEqual(['run']);
    expect(ids(applyFeedFilters(events, { ...DEFAULT_FEED_FILTERS, interests: ['dining-cooking'] }, mine))).toEqual(['wine']);
  });

  it('applies time, size and inclusivity, and can ignore time', () => {
    const week = { ...DEFAULT_FEED_FILTERS, time: 'week' as const };
    expect(ids(applyFeedFilters(events, week, mine))).toEqual(['run', 'yoga']);
    expect(ids(applyFeedFilters(events, week, mine, { ignoreTime: true }))).toEqual(['run', 'yoga', 'comedy']);
    expect(ids(applyFeedFilters(events, { ...DEFAULT_FEED_FILTERS, size: ['small'] }, mine))).toEqual(['yoga']);
    expect(ids(applyFeedFilters(events, { ...DEFAULT_FEED_FILTERS, womenOnly: true }, mine))).toEqual(['yoga']);
  });


  it('counts active chips for "Clear filters"', () => {
    expect(activeFilterCount(DEFAULT_FEED_FILTERS)).toBe(0);
    expect(activeFilterCount({ ...DEFAULT_FEED_FILTERS, interests: ['sports'], time: 'week' })).toBe(2);
  });
});

describe('thin feed suggestions', () => {
  const soon = (id: string, category: string, days = 2) => ev(id, category, { date: new Date(Date.now() + days * DAY) });
  const pool = [
    soon('salsa', 'Dance'),
    soon('gig1', 'Music & live events'),
    soon('gig2', 'Music & live events'),
    soon('yoga', 'Health & wellness'),
    soon('later-gig', 'Music & live events', 20),
    soon('run1', 'Sports'),
    soon('run2', 'Sports'),
    soon('run3', 'Sports'),
  ];

  it('suggests the nearest interests with events this week, closest first', () => {
    const thin = thinFeedSuggestions(pool, { ...DEFAULT_FEED_FILTERS, interests: ['dance'] }, []);
    expect(thin?.count).toBe(1);
    expect(thin?.related).toEqual([
      { id: 'music-live', count: 2 },
      { id: 'health-wellness', count: 1 },
      { id: 'sports', count: 3 },
    ]);
    // Only this week's events, none from the member's own feed.
    expect(ids(thin!.events)).not.toContain('later-gig');
    expect(ids(thin!.events)).not.toContain('salsa');
  });

  it('stays out of the way when the feed has enough events', () => {
    expect(thinFeedSuggestions(pool, { ...DEFAULT_FEED_FILTERS, interests: ['sports'] }, [])).toBeNull();
  });

  it('uses the profile interests when "My interests" is on', () => {
    const thin = thinFeedSuggestions(pool, DEFAULT_FEED_FILTERS, ['dance']);
    expect(thin?.related[0].id).toBe('music-live');
  });

  it('keeps the other filters, and shows nothing when nothing nearby has events', () => {
    const womenOnly = { ...DEFAULT_FEED_FILTERS, interests: ['dance'], womenOnly: true };
    expect(thinFeedSuggestions(pool, womenOnly, [])).toBeNull();
  });

  it('every interest has three related ones that exist', () => {
    const all = Object.keys(RELATED_INTERESTS);
    for (const [id, rel] of Object.entries(RELATED_INTERESTS)) {
      expect(rel).toHaveLength(3);
      rel.forEach(r => {
        expect(all).toContain(r);
        expect(r).not.toBe(id);
      });
    }
  });
});

describe('community partners and the filter bar', () => {
  const opts = { allInterestsByDefault: true };
  it('keeps every interest while "My interests" is on', () => {
    expect(ids(applyFeedFilters(events, DEFAULT_FEED_FILTERS, [], opts))).toEqual(['run', 'yoga', 'comedy', 'wine']);
  });
  it('narrows to the picked interest chips', () => {
    expect(ids(applyFeedFilters(events, { ...DEFAULT_FEED_FILTERS, interests: ['sports'] }, [], opts))).toEqual(['run']);
  });
  it('applies time, size and the inclusivity toggles too', () => {
    expect(ids(applyFeedFilters(events, { ...DEFAULT_FEED_FILTERS, time: 'week' }, [], opts))).toEqual(['run', 'yoga', 'wine']);
    expect(ids(applyFeedFilters(events, { ...DEFAULT_FEED_FILTERS, size: ['small'] }, [], opts))).toEqual(['yoga']);
    expect(ids(applyFeedFilters(events, { ...DEFAULT_FEED_FILTERS, womenOnly: true }, [], opts))).toEqual(['yoga']);
  });
});
