import { describe, expect, it } from 'vitest';
import { shareEventText } from '@/lib/shareEvent';

describe('shareEventText', () => {
  it('captions the shared link with the event title, day, 24-hour start time and place', () => {
    const text = shareEventText({
      id: 'e1',
      title: 'Sunset Run',
      date: new Date(2026, 11, 13),
      time: '6:00 PM',
      location: 'Foz do Douro',
    });
    expect(text).toBe('Found this on SYNC: Sunset Run · Sun 13 Dec · 18:00 · Foz do Douro');
  });

  it('leaves out a missing time or place', () => {
    const text = shareEventText({ id: 'e2', title: 'Art Picnic', date: new Date(2026, 11, 14), time: '', location: '' });
    expect(text).toBe('Found this on SYNC: Art Picnic · Mon 14 Dec');
  });
});
