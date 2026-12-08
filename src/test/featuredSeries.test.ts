import { describe, it, expect } from 'vitest';
import { partnerNames } from '@/components/FeaturedPartnerSection';
import { nextOfEachSeries, nextDatesOnly, upcomingDatesOf } from '@/lib/series';
import { Event } from '@/types/event';

const ev = (id: string, seriesId?: string, title = id, organizer = 'Club', day = 1) =>
  ({ id, seriesId, title, organizer: { name: organizer }, date: new Date(2030, 0, day) }) as unknown as Event;

describe('repeating events: one card each', () => {
  it('keeps the first date of each series and every one-off', () => {
    const list = [ev('run-12', 'run'), ev('flow-13', 'flow'), ev('run-19', 'run'), ev('talk'), ev('flow-20', 'flow'), ev('quiz')];
    expect(list.filter(nextOfEachSeries()).map(e => e.id)).toEqual(['run-12', 'flow-13', 'talk', 'quiz']);
  });

  it('treats the same organiser and title as one repeating event, even without a series', () => {
    const list = [
      ev('games-3', undefined, 'Board games: play and meet', 'Café', 3),
      ev('games-1', undefined, 'Board Games: Play and Meet!', 'Café', 1),
      ev('games-other-host', undefined, 'Board games: play and meet', 'Bar', 2),
    ];
    expect(nextDatesOnly(list).map(e => e.id)).toEqual(['games-1', 'games-other-host']);
  });

  it('lists every upcoming date of a series, soonest first', () => {
    const all = [ev('run-19', 'run', 'Run', 'Club', 19), ev('run-12', 'run', 'Run', 'Club', 12), ev('talk', undefined, 'Talk', 'Club', 13), ev('run-old', 'run', 'Run', 'Club', 1)];
    const now = new Date(2030, 0, 5).getTime();
    expect(upcomingDatesOf(all[1], all, now).map(e => e.id)).toEqual(['run-12', 'run-19']);
  });
});

describe('featured partners: partner pills', () => {
  const by = (id: string, name?: string) => ({ id, organizer: name ? { name } : undefined }) as Event;
  it('lists each partner once, most events first, then by name', () => {
    const list = [by('a', 'Healing House'), by('b', 'Founders Running Club'), by('c', 'Founders Running Club'), by('d', 'Expat Girls Porto'), by('e')];
    expect(partnerNames(list)).toEqual(['Founders Running Club', 'Expat Girls Porto', 'Healing House']);
  });
});
