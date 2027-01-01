import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));

import Unsubscribe from '@/pages/Unsubscribe';

const TOKEN = '59f2fceb-bafd-4975-96af-fd04857b3f16';
const open = (query: string) =>
  render(<MemoryRouter initialEntries={[`/unsubscribe?${query}`]}><Unsubscribe /></MemoryRouter>);

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: true, error: null });
});

describe('unsubscribe page', () => {
  it.each([
    ['', 'unsubscribe_tag_reminders', 'Reminder emails are off'],
    ['&list=weekly', 'unsubscribe_weekly_email', 'Weekly emails are off'],
    ['&list=all', 'unsubscribe_all_emails', 'All SYNC emails are off'],
  ])('link "%s" stops only what it says', async (list, fn, title) => {
    open(`token=${TOKEN}${list}`);
    expect(await screen.findByRole('heading', { name: title })).toBeTruthy();
    expect(rpc.mock.calls).toEqual([[fn, { p_token: TOKEN }]]);
  });

  it('offers to stop everything after turning reminders off', async () => {
    open(`token=${TOKEN}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Stop all SYNC emails' }));
    expect(await screen.findByRole('heading', { name: 'All SYNC emails are off' })).toBeTruthy();
    expect(rpc).toHaveBeenLastCalledWith('unsubscribe_all_emails', { p_token: TOKEN });
    expect(screen.queryByRole('button', { name: 'Stop all SYNC emails' })).toBeNull();
  });

  it('says so when the link is broken or unknown', async () => {
    open('token=nope&list=all');
    expect(await screen.findByRole('heading', { name: 'Link not working' })).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });
});
