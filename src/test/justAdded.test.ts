import { describe, it, expect } from 'vitest';
import { Event } from '@/types/event';
import { pickJustAdded } from '@/lib/memberStart';

const HOUR = 3600_000;
const now = Date.UTC(2026, 11, 16, 12);
const ev = (id: string, addedHoursAgo: number | null, extra: Partial<Event> = {}): Event =>
  ({
    id, title: id, description: '', date: new Date(now + 48 * HOUR), time: '', location: '', imageUrl: '',
    source: 'meetup', vibe: 'social', groupSize: 'medium', maxParticipants: 0, currentParticipants: 0,
    participants: [], category: 'Sports', tags: [],
    addedAt: addedHoursAgo === null ? undefined : new Date(now - addedHoursAgo * HOUR),
    ...extra,
  }) as Event;
const none = () => false;

describe('Just added', () => {
  it('shows events published in the last 24 hours, newest first', () => {
    const list = [ev('a', 20), ev('b', 2), ev('old', 30), ev('unknown', null)];
    expect(pickJustAdded(list, ['sports'], none, undefined, now).map(e => e.id)).toEqual(['b', 'a']);
  });
  it('leaves out past, registered, full, unlisted, featured and off-interest events', () => {
    const list = [
      ev('past', 1, { date: new Date(now - HOUR) }),
      ev('going', 1),
      ev('full', 1, { maxParticipants: 5, currentParticipants: 5 }),
      ev('private', 1, { unlisted: true }),
      ev('featured', 1),
      ev('art', 1, { category: 'Arts & culture' }),
      ev('ok', 1),
    ];
    expect(pickJustAdded(list, ['sports'], id => id === 'going', 'featured', now).map(e => e.id)).toEqual(['ok']);
  });
  it('shows one date per repeating event', () => {
    const list = [ev('w1', 1, { seriesId: 's' }), ev('w2', 1, { seriesId: 's' })];
    expect(pickJustAdded(list, ['sports'], none, undefined, now)).toHaveLength(1);
  });
});
