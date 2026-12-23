import { describe, expect, it } from 'vitest';
import { hoursLeftToTag, missingDetails, missingDetailsLabel, whenLabel } from '@/lib/checkinOnboarding';

describe('post-event onboarding', () => {
  it('names the missing details in words', () => {
    expect(missingDetailsLabel({ photo: true, nationality: true, neighborhood: true })).toBe('photo, nationality and neighbourhood');
    expect(missingDetailsLabel({ photo: false, nationality: true, neighborhood: true })).toBe('nationality and neighbourhood');
    expect(missingDetailsLabel({ photo: true, nationality: false, neighborhood: false })).toBe('photo');
  });

  it('counts whole hours left to tag, never below zero', () => {
    const now = Date.parse('2026-12-21T12:00:00Z');
    expect(hoursLeftToTag(new Date('2026-12-23T12:30:00Z'), now)).toBe(48);
    expect(hoursLeftToTag(new Date('2026-12-21T11:00:00Z'), now)).toBe(0);
  });

  it('asks only for the details that are missing', () => {
    expect(missingDetails({ photo: 'x', nationality: 'Canadian', neighborhood: '' })).toEqual({
      photo: false,
      nationality: false,
      neighborhood: true,
    });
    expect(missingDetails({ nationality: '  ' })).toEqual({ photo: true, nationality: true, neighborhood: true });
  });

  it('labels the event day in Porto time', () => {
    const now = new Date('2026-12-21T12:00:00Z');
    expect(whenLabel(new Date('2026-12-20T19:30:00Z'), now)).toBe('Yesterday · 19:30');
    expect(whenLabel(new Date('2026-12-21T09:00:00Z'), now)).toBe('Today · 09:00');
    expect(whenLabel(new Date('2026-12-02T18:00:00Z'), now)).toBe('2 Dec · 18:00');
  });
});
