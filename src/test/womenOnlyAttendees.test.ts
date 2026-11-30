import { describe, expect, it } from 'vitest';
import { rowToEvent, sampleFacesFor } from '@/lib/liveEvents';
import { mockWomenParticipantIds } from '@/data/mockData';

const baseRow = {
  source: 'expat-girls-porto',
  source_event_id: 'x',
  source_url: 'https://example.com',
  title: 'Air UP',
  description: null,
  starts_at: '2026-11-14T10:00:00Z',
  tags: [],
};

describe('attendee faces', () => {
  it('shows no made-up attendees on real events', () => {
    const event = rowToEvent({ ...baseRow, id: 'event-1', women_only: false } as never);
    expect(event.participants).toEqual([]);
  });

  it('test-mode sample faces only show women on women-only events', () => {
    for (let i = 0; i < 50; i++) {
      const faces = sampleFacesFor(`event-${i}`, true);
      expect(faces.length).toBeGreaterThan(0);
      for (const p of faces) expect(mockWomenParticipantIds).toContain(p.id);
    }
  });
});
