import { describe, expect, it } from 'vitest';
import {
  SNOOZE_MS,
  hoursLeftToTag,
  isCheckinOnboardingSnoozed,
  missingDetails,
  snoozeCheckinOnboarding,
  whenLabel,
} from '@/lib/checkinOnboarding';

const memoryStorage = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
};

describe('post-event onboarding', () => {
  it('Later hides the tour until the next day', () => {
    const s = memoryStorage();
    const now = Date.parse('2026-12-21T20:00:00Z');
    expect(isCheckinOnboardingSnoozed(s, now)).toBe(false);
    snoozeCheckinOnboarding(s, now);
    expect(isCheckinOnboardingSnoozed(s, now + 60_000)).toBe(true);
    expect(isCheckinOnboardingSnoozed(s, now + SNOOZE_MS + 1)).toBe(false);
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
