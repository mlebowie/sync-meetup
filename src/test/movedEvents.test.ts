import { describe, expect, it } from 'vitest';
import { resolveSharedEventId } from '@/lib/movedEvents';

describe('shared links to re-created events', () => {
  it('opens the new Christmas Run event from the link sent to attendees', () => {
    expect(resolveSharedEventId('31018f22-b065-42a4-9129-b5e2ed7e7dd7')).toBe('3ba7003e-2e2b-4215-b20f-6f13f4819e1f');
  });
  it('leaves other links alone', () => {
    expect(resolveSharedEventId('3ba7003e-2e2b-4215-b20f-6f13f4819e1f')).toBe('3ba7003e-2e2b-4215-b20f-6f13f4819e1f');
    expect(resolveSharedEventId(null)).toBeNull();
  });
});
