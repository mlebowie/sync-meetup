import { describe, expect, it } from 'vitest';
import { pastEventsFor } from '@/lib/pastEvents';
import type { Event } from '@/types/event';

const now = new Date('2026-12-31T14:00:00Z').getTime();
const ev = (id: string, date: string, extra: Partial<Event> = {}) => ({ id, date: new Date(date), ...extra }) as Event;
const list = (events: Event[], attendance: [string, { confirmed: boolean; didNotGo?: boolean }][]) =>
  pastEventsFor({ events: new Map(events.map(e => [e.id, e])), attendance: new Map(attendance) }, now).map(e => e.id);

describe('past events on the calendar', () => {
  it('lists registered events that are over, latest first, confirmed or not', () => {
    expect(list(
      [ev('run', '2026-12-12T10:00:00Z'), ev('yin', '2026-12-30T19:00:00Z'), ev('next', '2027-01-03T16:30:00Z')],
      [['run', { confirmed: true }], ['yin', { confirmed: false }], ['next', { confirmed: false }]],
    )).toEqual(['yin', 'run']);
  });

  it('waits for the end time', () => {
    expect(list([ev('long', '2026-12-31T10:00:00Z', { endsAt: new Date('2026-12-31T18:00:00Z') })], [['long', { confirmed: true }]])).toEqual([]);
  });

  it('leaves out events they missed, and hidden ones they never confirmed', () => {
    expect(list(
      [ev('missed', '2026-12-20T10:00:00Z'), ev('hidden', '2026-12-26T21:00:00Z', { hidden: true }), ev('went', '2026-12-25T21:00:00Z', { hidden: true })],
      [['missed', { confirmed: false, didNotGo: true }], ['hidden', { confirmed: false }], ['went', { confirmed: true }]],
    )).toEqual(['went']);
  });
});
