import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import WeeklyEmailCard, { WEEKLY_CARD_DISMISSED_KEY } from '@/components/WeeklyEmailCard';

let weeklyOn = false;
let session: { user: { id: string } } | null = { user: { id: 'u1' } };
const update = vi.fn((_v: unknown) => ({ eq: () => Promise.resolve({ error: null }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getSession: () => Promise.resolve({ data: { session } }) },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: { email_weekly: weeklyOn } }) }) }),
      update: (v: unknown) => update(v),
    }),
  },
}));
const toast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));

describe('Weekly email home card', () => {
  beforeEach(() => {
    localStorage.clear();
    weeklyOn = false;
    session = { user: { id: 'u1' } };
    update.mockClear();
    toast.mockClear();
  });

  it('asks members with the weekly email off, and Turn on saves it', async () => {
    render(<WeeklyEmailCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ email_weekly: true }));
    await waitFor(() => expect(screen.queryByText('Event picks for your week')).toBeNull());
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Weekly picks are on' }));
  });

  it('Not now hides it for good on this device, without saving anything', async () => {
    render(<WeeklyEmailCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    expect(localStorage.getItem(WEEKLY_CARD_DISMISSED_KEY)).not.toBeNull();
    expect(update).not.toHaveBeenCalled();
    expect(screen.queryByText('Event picks for your week')).toBeNull();
  });

  it('stays hidden when the email is already on, for guests, or once dismissed', async () => {
    weeklyOn = true;
    const { unmount } = render(<WeeklyEmailCard />);
    await new Promise(r => setTimeout(r, 20));
    expect(screen.queryByText('Event picks for your week')).toBeNull();
    unmount();
    weeklyOn = false;
    session = null;
    const second = render(<WeeklyEmailCard />);
    await new Promise(r => setTimeout(r, 20));
    expect(screen.queryByText('Event picks for your week')).toBeNull();
    second.unmount();
    session = { user: { id: 'u1' } };
    localStorage.setItem(WEEKLY_CARD_DISMISSED_KEY, 'x');
    render(<WeeklyEmailCard />);
    await new Promise(r => setTimeout(r, 20));
    expect(screen.queryByText('Event picks for your week')).toBeNull();
  });
});
