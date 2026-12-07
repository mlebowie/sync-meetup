import { describe, expect, it } from 'vitest';
import { rowToEvent } from '@/lib/liveEvents';
import { ticketUrl } from '@/lib/ticketing';

const baseRow = {
  id: 'frc-xmas',
  source: 'partner',
  source_event_id: 'founders-running-club-2026-12-12-1000-founders-run-club-christmas-run',
  source_url: 'https://lu.ma/frc',
  title: 'Founders Run Club Christmas Run',
  description: null,
  starts_at: '2026-12-12T10:00:00Z',
  tags: ['sync-partner'],
  register_url: 'https://lu.ma/frc',
  also_on: ['https://meetup.com/frc'],
};

describe('events with no registration link', () => {
  it('drop every outside link when tagged no-link, even a partner sign-up page', () => {
    const event = rowToEvent({ ...baseRow, source_url: '', tags: ['sync-partner', 'no-link'] } as never);
    expect(event.sourceUrl).toBeUndefined();
    expect(event.registerUrl).toBeUndefined();
    expect(event.alsoOn).toBeUndefined();
    expect(ticketUrl(event)).toBeUndefined();
    expect(event.tags).not.toContain('no-link');
    expect(event.partner).toBe(true);
  });

  it('keep the links on ordinary events', () => {
    const event = rowToEvent(baseRow as never);
    expect(event.sourceUrl).toBe('https://lu.ma/frc');
    expect(event.registerUrl).toBe('https://lu.ma/frc');
  });
});

describe('private (unlisted) events', () => {
  it('are marked unlisted and keep the tag out of the topics', () => {
    const event = rowToEvent({ ...baseRow, tags: ['sync-partner', 'unlisted', 'no-link'] } as never);
    expect(event.unlisted).toBe(true);
    expect(event.tags).not.toContain('unlisted');
  });

  it('share link opens the event', async () => {
    const { privateEventLink } = await import('@/lib/privateEvents');
    expect(privateEventLink('abc', 'https://sync-meetup.vercel.app')).toBe('https://sync-meetup.vercel.app/?event=abc');
  });
});
