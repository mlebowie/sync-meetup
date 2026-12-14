import { describe, expect, it } from 'vitest';
import { checkinUrl, cleanCode, refFromOrganizer, windowLabel } from '@/lib/checkin';
import { isAllowedReturnTo, peekReturnTo, setReturnTo, takeReturnTo } from '@/lib/returnTo';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};

describe('check-in codes and links', () => {
  it('accepts only lower-case codes of 6 to 40 letters, digits and dashes', () => {
    expect(cleanCode('a1b2c3d4e5')).toBe('a1b2c3d4e5');
    expect(cleanCode(' A1B2C3D4E5 ')).toBe('a1b2c3d4e5');
    expect(cleanCode('abc')).toBeNull();
    expect(cleanCode('abc/../def')).toBeNull();
    expect(cleanCode(undefined)).toBeNull();
  });

  it('builds the link with a clean referral tag only', () => {
    expect(checkinUrl('https://sync.app/', 'a1b2c3d4e5', 'founders-run-club')).toBe(
      'https://sync.app/checkin/a1b2c3d4e5?ref=founders-run-club',
    );
    expect(checkinUrl('https://sync.app', 'a1b2c3d4e5', 'bad ref!')).toBe('https://sync.app/checkin/a1b2c3d4e5');
    expect(checkinUrl('https://sync.app', 'a1b2c3d4e5', null)).toBe('https://sync.app/checkin/a1b2c3d4e5');
  });

  it('turns the organiser name into a referral tag', () => {
    expect(refFromOrganizer('Founders Run Club')).toBe('founders-run-club');
    expect(refFromOrganizer('Café São João!')).toBe('cafe-sao-joao');
    expect(refFromOrganizer(null)).toBe('checkin');
  });

  it('says when check-in opens, is open or has closed, in Porto time', () => {
    const ev = { opensAt: new Date('2026-12-12T09:00:00Z'), closesAt: new Date('2026-12-12T14:00:00Z') };
    expect(windowLabel(ev, new Date('2026-12-12T08:00:00Z'))).toBe('Check-in opens Saturday 12 December at 09:00');
    expect(windowLabel(ev, new Date('2026-12-12T11:00:00Z'))).toBe('Check-in open until Saturday 12 Dec, 14:00');
    // A late window that runs into the next days names the day.
    const late = { ...ev, closesAt: new Date('2026-12-15T21:30:00Z') };
    expect(windowLabel(late, new Date('2026-12-14T20:00:00Z'))).toBe('Check-in open until Tuesday 15 Dec, 21:30');
    expect(windowLabel(ev, new Date('2026-12-12T15:00:00Z'))).toBe('Check-in for this event has closed');
  });
});

describe('return to the check-in page after sign-up', () => {
  it('keeps only check-in paths', () => {
    expect(isAllowedReturnTo('/checkin/a1b2c3d4e5?auto=1')).toBe(true);
    expect(isAllowedReturnTo('https://evil.example/checkin/a1b2c3d4e5')).toBe(false);
    expect(isAllowedReturnTo('//evil.example')).toBe(false);
    expect(isAllowedReturnTo('/profile')).toBe(false);
  });

  it('hands the path over once, for an hour', () => {
    const s = memory();
    setReturnTo('/checkin/a1b2c3d4e5?auto=1', s, 1000);
    expect(peekReturnTo(s, 2000)).toBe('/checkin/a1b2c3d4e5?auto=1');
    expect(takeReturnTo(s, 2000)).toBe('/checkin/a1b2c3d4e5?auto=1');
    expect(takeReturnTo(s, 3000)).toBeNull();

    setReturnTo('/checkin/a1b2c3d4e5', s, 0);
    expect(takeReturnTo(s, 61 * 60 * 1000)).toBeNull();
  });
});
