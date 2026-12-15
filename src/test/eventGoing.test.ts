import { describe, expect, it } from 'vitest';
import { goingCount, groupGoing } from '@/lib/eventGoing';

describe("who's going", () => {
  it('groups registrations by event with first name, photo and total', () => {
    const map = groupGoing([
      { event_id: 'e1', user_id: 'u1', first_name: 'Lisa', photo: 'https://x/lisa.jpg', going_count: 3 },
      { event_id: 'e1', user_id: 'u2', first_name: '', photo: null, going_count: 3 },
      { event_id: 'e2', user_id: 'u3', first_name: 'Magda', photo: null, going_count: 1 },
    ]);
    expect(map.get('e1')?.count).toBe(3);
    expect(map.get('e1')?.people.map(p => p.name)).toEqual(['Lisa', 'SYNC member']);
    expect(map.get('e1')?.people[0].avatar).toBe('https://x/lisa.jpg');
    expect(map.get('e2')?.people[0].avatar).toBeTruthy();
  });

  it("carries each person's events attended count", () => {
    const map = groupGoing([
      { event_id: 'e1', user_id: 'u1', first_name: 'Lisa', photo: null, going_count: 2, attended_count: 4, shared_count: 2 },
      { event_id: 'e1', user_id: 'u2', first_name: 'Ana', photo: null, going_count: 2, attended_count: 0, shared_count: 0 },
    ]);
    expect(map.get('e1')?.people.map(p => p.totalAttended)).toEqual([4, 0]);
    expect(map.get('e1')?.people.map(p => p.sharedEvents)).toEqual([2, 0]);
  });

  it('uses the higher of the source count and SYNC registrations', () => {
    expect(goingCount(0, { people: [], count: 4 })).toBe(4);
    expect(goingCount(30, { people: [], count: 4 })).toBe(30);
    expect(goingCount(5, undefined)).toBe(5);
  });
});
