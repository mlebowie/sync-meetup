import { describe, it, expect } from 'vitest';
import { withHostDetails } from '@/lib/liveEvents';
import { organizerKey } from '@/lib/organizerProfiles';
import { Event } from '@/types/event';

const by = (name?: string) => ({ id: name ?? 'none', organizer: name ? { name } : undefined }) as unknown as Event;

describe('host pictures and links on events', () => {
  it('are matched by name, and left out for hosts without one', () => {
    const avatars = new Map([[organizerKey('Cozy Yoga'), 'https://x/logo.png']]);
    const out = withHostDetails([by('COZY yoga'), by('Fisga'), by()], avatars, new Map([[organizerKey('Fisga'), { website: 'https://fisga.space', instagram: 'fisga.space' }]]));
    expect(out.map(e => e.organizer?.avatar)).toEqual(['https://x/logo.png', undefined, undefined]);
    expect(out.map(e => e.organizer?.social?.instagram)).toEqual([undefined, 'fisga.space', undefined]);
  });
});
