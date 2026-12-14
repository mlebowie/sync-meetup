import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useTicketPending, setTicketPending } from '@/lib/ticketing';

describe('useTicketPending', () => {
  beforeEach(() => localStorage.clear());

  it('updates every card showing the same event, not only the one clicked', () => {
    const a = renderHook(() => useTicketPending('evt-1'));
    const b = renderHook(() => useTicketPending('evt-1'));
    expect(a.result.current).toBe(false);
    act(() => setTicketPending('evt-1', true));
    expect(a.result.current).toBe(true);
    expect(b.result.current).toBe(true);
  });

  it('re-reads when the person comes back to the SYNC tab', () => {
    const { result } = renderHook(() => useTicketPending('evt-2'));
    // Written elsewhere (another tab), with no notification in this one.
    localStorage.setItem('sync.ticketPending.v1', JSON.stringify(['evt-2']));
    expect(result.current).toBe(false);
    act(() => { window.dispatchEvent(new Event('focus')); });
    expect(result.current).toBe(true);
  });
});
