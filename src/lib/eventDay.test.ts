import { describe, expect, it } from 'vitest';
import { eventDayLabel } from './eventDay';
import { endsAtIso, isMultiDay, lisbonToIso } from './lisbonTime';

describe('events over several days', () => {
  it('treats a market from 5 to 8 Dec as several days', () => {
    expect(isMultiDay(lisbonToIso('2026-12-05', '10:00'), lisbonToIso('2026-12-08', '19:00'))).toBe(true);
  });

  it('does not treat an evening past midnight as several days', () => {
    expect(isMultiDay(lisbonToIso('2026-12-05', '23:00'), lisbonToIso('2026-12-06', '01:00'))).toBe(false);
    expect(isMultiDay(lisbonToIso('2026-12-05', '23:00'), null)).toBe(false);
  });

  it('shows the range on the card', () => {
    expect(eventDayLabel({ date: new Date(2026, 11, 5, 10), endDate: new Date(2026, 11, 8, 19) })).toBe('Dec 5–8');
    expect(eventDayLabel({ date: new Date(2026, 10, 30, 10), endDate: new Date(2026, 11, 2, 19) })).toBe('Nov 30 – Dec 2');
    expect(eventDayLabel({ date: new Date(2026, 11, 5, 10) })).toBe('Sat, Dec 5');
  });

  it('ends on the last day at closing time', () => {
    expect(endsAtIso('2026-12-05', '10:00', '19:00', '2026-12-08')).toBe(lisbonToIso('2026-12-08', '19:00'));
    expect(endsAtIso('2026-12-05', '10:00', null, '2026-12-08')).toBe(lisbonToIso('2026-12-08', '23:59'));
    expect(endsAtIso('2026-12-05', '23:00', '01:00')).toBe(lisbonToIso('2026-12-06', '01:00'));
    expect(endsAtIso('2026-12-05', '19:00', null)).toBeNull();
  });
});
