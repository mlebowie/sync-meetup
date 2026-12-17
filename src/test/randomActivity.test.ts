import { describe, it, expect } from 'vitest';
import { Event } from '@/types/event';
import { pickRandomActivity } from '@/lib/memberStart';

const now = Date.UTC(2026, 11, 17, 12);
const ev = (id: string, category: string, hours = 24, extra: Partial<Event> = {}): Event =>
  ({ id, title: id, date: new Date(now + hours * 3600_000), category, tags: [], maxParticipants: 0, currentParticipants: 0, ...extra }) as Event;
const none = () => false;

describe('Choose a random activity for me', () => {
  it('prefers something outside your interests in the next week', () => {
    const list = [ev('run', 'Sports'), ev('pottery', 'Arts & culture'), ev('far', 'Arts & culture', 24 * 10)];
    expect(pickRandomActivity(list, ['sports'], none, [], now, () => 0)?.id).toBe('pottery');
  });
  it('skips the current pick, past, full and registered events', () => {
    const list = [
      ev('current', 'Arts & culture'),
      ev('past', 'Arts & culture', -2),
      ev('full', 'Arts & culture', 24, { maxParticipants: 2, currentParticipants: 2 }),
      ev('going', 'Arts & culture'),
      ev('ok', 'Sports'),
    ];
    expect(pickRandomActivity(list, ['sports'], id => id === 'going', ['current'], now, () => 0)?.id).toBe('ok');
  });
});
