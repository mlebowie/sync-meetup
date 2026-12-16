import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { blockedPairsAt } from '@/components/AttendancePanel';
import { wipeLocalSyncData } from '@/lib/deleteAccount';
import { buildConfirmEmail, buildDeletedEmail } from '../../supabase/functions/delete-account/email';

const rpc = vi.fn();
const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpc(...args),
    functions: { invoke: (...args: unknown[]) => invoke(...args) },
    from: () => ({ select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }) }),
  },
}));
const toast = vi.fn();
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));

describe('Don\'t-pair list for matched events', () => {
  const attendees = [
    { user_id: 'a', name: 'Ana', photo: null, registered_at: '', confirmed_at: null },
    { user_id: 'b', name: 'Rui', photo: null, registered_at: '', confirmed_at: null },
    { user_id: 'c', name: 'Mia', photo: null, registered_at: '', confirmed_at: null },
  ];

  it('names only pairs where both are at the event, once each', () => {
    const blocks = [
      { blocker_id: 'a', blocked_id: 'b', blocker_name: 'Ana Silva', blocked_name: 'Rui Costa' },
      { blocker_id: 'b', blocked_id: 'a', blocker_name: 'Rui Costa', blocked_name: 'Ana Silva' },
      { blocker_id: 'c', blocked_id: 'z', blocker_name: 'Mia', blocked_name: 'Zé' },
    ];
    expect(blockedPairsAt(attendees, blocks)).toEqual(['Ana Silva and Rui Costa']);
  });
});

describe('Delete account emails', () => {
  it('asks to confirm with the link and says it cannot be undone', () => {
    const m = buildConfirmEmail('Ana', 'https://sync-meetup.app/delete-account?token=abc');
    expect(m.subject).toBe('Confirm you want to delete your SYNC account');
    expect(m.text).toContain('https://sync-meetup.app/delete-account?token=abc');
    expect(m.text).toContain("can't be undone");
    expect(m.html).toContain('Hi Ana,');
    expect(m.text).not.toMatch(/[!—]/);
  });

  it('confirms the deletion afterwards', () => {
    const m = buildDeletedEmail(null, 'https://sync-meetup.app');
    expect(m.subject).toBe('Your SYNC account has been deleted');
    expect(m.text.startsWith('Hi,')).toBe(true);
  });
});

describe('wipeLocalSyncData', () => {
  it('removes SYNC keys only', () => {
    localStorage.setItem('sync.userProfile.v1', '{}');
    localStorage.setItem('sync:tag-notes', '{}');
    localStorage.setItem('sync_ref', 'x');
    localStorage.setItem('other-app', 'keep');
    wipeLocalSyncData();
    expect(localStorage.getItem('sync.userProfile.v1')).toBeNull();
    expect(localStorage.getItem('sync:tag-notes')).toBeNull();
    expect(localStorage.getItem('sync_ref')).toBeNull();
    expect(localStorage.getItem('other-app')).toBe('keep');
  });
});

describe('RemoveConnectionDialog', () => {
  beforeEach(() => {
    rpc.mockReset();
    toast.mockReset();
  });

  it('sends the "don\'t match" choice with the removal', async () => {
    const { startConnectionsDb } = await import('@/lib/connectionsDb');
    rpc.mockResolvedValue({ data: [], error: null });
    await startConnectionsDb('11111111-1111-1111-1111-111111111111').catch(() => undefined);
    const { default: RemoveConnectionDialog } = await import('@/components/RemoveConnectionDialog');
    const onRemoved = vi.fn();
    render(
      <RemoveConnectionDialog
        personId="22222222-2222-2222-2222-222222222222"
        firstName="Rui"
        open
        onOpenChange={() => undefined}
        onRemoved={onRemoved}
      />,
    );
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove connection' }));
    await waitFor(() => expect(onRemoved).toHaveBeenCalled());
    expect(rpc).toHaveBeenCalledWith('remove_connection', {
      p_other_id: '22222222-2222-2222-2222-222222222222',
      p_no_rematch: true,
    });
  });
});

describe('DeleteAccountDialog', () => {
  it('only emails a link on the first confirmation', async () => {
    invoke.mockResolvedValue({ data: { ok: true, email: 'ana@example.com' }, error: null });
    const { default: DeleteAccountDialog } = await import('@/components/DeleteAccountDialog');
    render(<DeleteAccountDialog open onOpenChange={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'Email me a confirmation link' }));
    await screen.findByText('Check your email');
    expect(invoke).toHaveBeenCalledWith('delete-account', { body: { action: 'request' } });
    expect(screen.getByText('ana@example.com')).toBeTruthy();
  });
});
