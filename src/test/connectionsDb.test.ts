import { describe, expect, it, beforeEach } from 'vitest';
import { __resetConnectionsDb, findPerson, getConnectionsDb, isDbId, toPerson } from '@/lib/connectionsDb';

describe('connectionsDb', () => {
  beforeEach(() => __resetConnectionsDb());

  it('treats only uuids as database ids', () => {
    expect(isDbId('8ad43fcb-1636-48e8-81cb-8a30c8cda12d')).toBe(true);
    expect(isDbId('7')).toBe(false);
    expect(isDbId('test-demo-brunch')).toBe(false);
    expect(isDbId(null)).toBe(false);
  });

  it('builds a person with a fallback name and an initial when there is no photo', () => {
    const p = toPerson('8ad43fcb-1636-48e8-81cb-8a30c8cda12d', 'Ana', null);
    expect(p.name).toBe('Ana');
    expect(p.avatar.startsWith('data:image/svg+xml')).toBe(true);
    expect(toPerson('x', '  ', 'https://x/y.jpg')).toMatchObject({ name: 'SYNC member', avatar: 'https://x/y.jpg' });
  });

  it('finds nobody it has not loaded', () => {
    expect(findPerson('1')).toBeNull();
    expect(findPerson('11111111-1111-1111-1111-111111111111')).toBeNull();
    expect(findPerson(null)).toBeNull();
  });

  it('starts signed out and empty', () => {
    const s = getConnectionsDb();
    expect(s.userId).toBeNull();
    expect(s.connections.size).toBe(0);
    expect(s.toTag).toEqual([]);
  });
});

import { dueReflections, timeLeftLabel } from '@/lib/connectionsDb';

describe('tag reminder', () => {
  const now = Date.UTC(2026, 11, 3, 12);
  const h = (n: number) => new Date(now + n * 3_600_000);
  const window = (eventId: string, closesIn: number) => ({ eventId, confirmed: false, closesAt: h(closesIn), endedAt: h(closesIn - 72) });

  it('says how long is left', () => {
    expect(timeLeftLabel(h(60), now)).toBe('2 days left');
    expect(timeLeftLabel(h(25), now)).toBe('1 day left');
    expect(timeLeftLabel(h(5.5), now)).toBe('5 hours left');
    expect(timeLeftLabel(h(1.2), now)).toBe('1 hour left');
    expect(timeLeftLabel(h(0.4), now)).toBe('Less than an hour left');
  });

  it('reminds until an event is both rated and tagged, the one closing soonest first', () => {
    const toTag = [window('a', 50), window('b', 10), window('c', -1), window('d', 5)];
    const signals = [{ taggedId: 'x', eventId: 'd', createdAt: h(-1) }];
    const due = (rated: string[], dismissed: string[] = []) =>
      dueReflections({ toTag, signals }, id => rated.includes(id), now, dismissed).map(t => [t.eventId, t.needsRating, t.needsTags]);
    // Tagged but not rated (d): still asks for the rating. Closed (c): gone.
    expect(due([])).toEqual([['d', true, false], ['b', true, true], ['a', true, true]]);
    // Rated and tagged: done. Rated only: still asks who they met.
    expect(due(['d', 'b'])).toEqual([['b', false, true], ['a', true, true]]);
    // "No one this time" finishes the tagging, not the rating.
    expect(due(['b'], ['a', 'b'])).toEqual([['d', true, false], ['a', true, false]]);
    // Went through to the end, skipping everything: never asks again.
    expect(dueReflections({ toTag, signals }, () => false, now, [], id => id !== 'a').map(t => t.eventId)).toEqual(['a']);
  });
});
