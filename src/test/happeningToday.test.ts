import { describe, it, expect } from 'vitest';
import { pickHappeningToday } from '@/lib/memberStart';
import { Event } from '@/types/event';

// Tuesday 15 Dec 2026, 10:00 in Porto (UTC+0 in winter).
const now = Date.parse('2026-12-15T10:00:00Z');
const ev = (id: string, iso: string, category = 'Sports', extra: Partial<Event> = {}) =>
  ({ id, title: id, category, tags: [], date: new Date(iso), maxParticipants: 0, currentParticipants: 0, ...extra }) as unknown as Event;
const notJoined = () => false;

describe('after the first event: happening today', () => {
  it('picks the soonest event still to come today in one of their interests', () => {
    const events = [
      ev('tonight-run', '2026-12-15T19:00:00Z'),
      ev('this-morning', '2026-12-15T08:00:00Z'), // already started
      ev('lunch-padel', '2026-12-15T13:00:00Z'),
      ev('gallery', '2026-12-15T11:00:00Z', 'Arts & culture'), // not their interest
      ev('tomorrow', '2026-12-16T09:00:00Z'),
    ];
    expect(pickHappeningToday(events, ['sports'], notJoined, now)).toEqual({ event: events[2], today: true });
  });

  it('skips events they already joined or that are full', () => {
    const events = [
      ev('joined', '2026-12-15T12:00:00Z'),
      ev('full', '2026-12-15T13:00:00Z', 'Sports', { maxParticipants: 10, currentParticipants: 10 }),
      ev('open', '2026-12-15T18:00:00Z'),
    ];
    expect(pickHappeningToday(events, ['sports'], id => id === 'joined', now)?.event.id).toBe('open');
  });

  it('falls back to the soonest this week when nothing is left today', () => {
    const events = [ev('thursday', '2026-12-17T18:00:00Z'), ev('wednesday', '2026-12-16T18:00:00Z'), ev('next-month', '2027-01-10T18:00:00Z')];
    expect(pickHappeningToday(events, ['sports'], notJoined, now)).toEqual({ event: events[1], today: false });
  });
});
