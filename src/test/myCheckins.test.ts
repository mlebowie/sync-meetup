import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
const from = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { rpc: (...a: unknown[]) => rpc(...a), from: (...a: unknown[]) => from(...a) },
}));

import { fetchMyCheckins } from '@/lib/checkin';

const row = (id: string, startsAt: string, extra = {}) => ({
  event_id: id,
  title: `Event ${id}`,
  venue_name: 'Glad Cafe',
  starts_at: startsAt,
  ends_at: null,
  late_window_until: null,
  code: `code-${id}`,
  ...extra,
});

describe('my check-ins on the calendar', () => {
  beforeEach(() => {
    rpc.mockReset();
    from.mockReset();
  });

  it('gets codes from the private lookup, never from the public events table', async () => {
    rpc.mockResolvedValue({ data: [row('a', '2027-01-16T14:00:00Z')], error: null });
    const list = await fetchMyCheckins(['a'], new Date('2027-01-16T15:00:00Z'));
    expect(rpc).toHaveBeenCalledWith('my_checkins', { p_event_ids: ['a'] });
    expect(from).not.toHaveBeenCalled();
    expect(list).toMatchObject([{ eventId: 'a', code: 'code-a', venueName: 'Glad Cafe' }]);
    expect(list[0].connectUntil.toISOString()).toBe('2027-01-19T17:00:00.000Z');
  });

  it('shows newest first, and only while connecting is open', async () => {
    rpc.mockResolvedValue({
      data: [
        row('closed', '2027-01-01T14:00:00Z'),
        row('older', '2027-01-14T14:00:00Z'),
        row('newer', '2027-01-16T14:00:00Z'),
        row('future', '2027-01-20T14:00:00Z'),
        row('late', '2027-01-02T14:00:00Z', { late_window_until: '2027-01-17T12:00:00Z' }),
      ],
      error: null,
    });
    const list = await fetchMyCheckins(['x'], new Date('2027-01-16T15:00:00Z'));
    expect(list.map((c) => c.eventId)).toEqual(['newer', 'older', 'late']);
  });

  it('shows nothing when there are no confirmed events or the lookup fails', async () => {
    expect(await fetchMyCheckins([])).toEqual([]);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: null, error: { message: 'no' } });
    expect(await fetchMyCheckins(['a'])).toEqual([]);
  });
});
