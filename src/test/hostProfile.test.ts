import { describe, expect, it } from 'vitest';
import { hostProfileFromEvents } from '@/lib/hostProfile';
import type { Event } from '@/types/event';

const ev = (category: string, host: string, imageUrl = '', live = true) =>
  ({ category, imageUrl, live, organizer: { name: host } }) as unknown as Event;

describe('hostProfileFromEvents', () => {
  it('lists the host’s real categories, most frequent first, and their event photos', () => {
    const events = [
      ev('Languages', 'Digital Nomads Porto', 'https://img/a.jpg'),
      ev('Social networking', 'Digital Nomads Porto', 'https://img/b.jpg'),
      ev('Social networking', 'digital nomads porto ', 'https://img/b.jpg'),
      ev('Dance', 'Someone else', 'https://img/c.jpg'),
    ];
    expect(hostProfileFromEvents('Digital Nomads Porto', events)).toEqual({
      types: ['Social networking', 'Languages'],
      photos: ['https://img/a.jpg', 'https://img/b.jpg'],
    });
  });

  it('shows nothing for sample events or a host with no events', () => {
    expect(hostProfileFromEvents('Porto Expat Runners', [ev('Sports', 'Porto Expat Runners', 'https://img/x.jpg', false)])).toEqual({ types: [], photos: [] });
  });
});
