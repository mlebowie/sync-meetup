import { describe, it, expect } from 'vitest';
import { nextOfEachSeries } from '@/components/FeaturedPartnerSection';
import { Event } from '@/types/event';

const ev = (id: string, seriesId?: string) => ({ id, seriesId }) as Event;

describe('featured partners: one card per recurring event', () => {
  it('keeps the first date of each series and every one-off', () => {
    const list = [ev('run-12', 'run'), ev('flow-13', 'flow'), ev('run-19', 'run'), ev('talk'), ev('flow-20', 'flow'), ev('quiz')];
    expect(list.filter(nextOfEachSeries()).map(e => e.id)).toEqual(['run-12', 'flow-13', 'talk', 'quiz']);
  });
});
