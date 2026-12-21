import { describe, it, expect } from 'vitest';
import { spotlightEvents, Spotlight } from '@/lib/spotlight';
import { Event } from '@/types/event';

const now = Date.parse('2026-12-16T12:00:00Z');
const ev = (id: string, iso: string) => ({ id, date: new Date(iso) }) as unknown as Event;
const spot: Spotlight = { id: 's', headline: '', subheading: '', interestIds: ['sports', 'outdoors'], eventIds: ['a', 'b', 'c'] };
const events = [ev('c', '2026-12-19T10:00:00Z'), ev('a', '2026-12-15T18:30:00Z'), ev('b', '2026-12-16T20:30:00Z'), ev('other', '2026-12-17T10:00:00Z')];

describe('spotlight section', () => {
  it('shows its upcoming events soonest first to members with sports or outdoors', () => {
    expect(spotlightEvents(spot, events, ['outdoors'], now).map(e => e.id)).toEqual(['b', 'c']);
    expect(spotlightEvents(spot, events, ['sports', 'languages'], now).map(e => e.id)).toEqual(['b', 'c']);
  });
  it('stays hidden for other members and once its events are over', () => {
    expect(spotlightEvents(spot, events, ['languages'], now)).toEqual([]);
    expect(spotlightEvents(spot, events, ['sports'], Date.parse('2026-12-21T00:00:00Z'))).toEqual([]);
  });
});

describe('adding events to a section from /curate', () => {
  it('includes events tagged with the section, alongside its listed ids', async () => {
    const { sectionsFromTags, sectionTag } = await import('@/lib/spotlight');
    const tagged = { ...ev('d', '2026-12-18T10:00:00Z'), sections: sectionsFromTags(['featured', sectionTag(spot)]) } as Event;
    expect(spotlightEvents(spot, [...events, tagged], ['sports'], now).map(e => e.id)).toEqual(['b', 'd', 'c']);
  });
});

describe('Get Race Ready!', () => {
  it('is only for members with Sports in their interests', async () => {
    const { RACE_READY } = await import('@/lib/spotlight');
    expect(RACE_READY.interestIds).toEqual(['sports']);
  });
});
