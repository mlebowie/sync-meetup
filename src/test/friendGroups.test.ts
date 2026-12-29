import { describe, expect, it } from 'vitest';
import { groupFriends, type Met } from '@/lib/friendGroups';
import { visibleInterests } from '@/lib/userProfile';

const met: Record<string, Met> = {
  a: { title: 'Sunday Brunch Club', date: new Date(2026, 10, 8) },
  b: { title: 'Salsa Night', date: new Date(2026, 11, 20) },
  c: { title: 'Sunday Brunch Club', date: new Date(2026, 11, 23) },
  d: null,
  e: { title: null, date: new Date(2026, 11, 28) },
};
const group = (by: 'latest' | 'event' | 'month') => groupFriends(['a', 'b', 'c', 'd', 'e'], id => met[id], by);

describe('groupFriends', () => {
  it('leaves the list as it is for latest chat', () => {
    expect(group('latest')).toEqual([{ label: null, ids: ['a', 'b', 'c', 'd', 'e'] }]);
  });
  it('groups by event, most recently met first, unknown last', () => {
    expect(group('event')).toEqual([
      { label: 'Sunday Brunch Club', ids: ['a', 'c'] },
      { label: 'Salsa Night', ids: ['b'] },
      { label: 'Other', ids: ['d', 'e'] },
    ]);
  });
  it('groups by the month you met', () => {
    expect(group('month').map(g => g.label)).toEqual(['December 2026', 'November 2026', 'Other']);
  });
});

describe('visibleInterests', () => {
  it('never shows religion or spirituality to someone else', () => {
    expect(visibleInterests(['religion', 'sports', 'spirituality', 'games']).map(i => i.id)).toEqual(['sports', 'games']);
  });
});
