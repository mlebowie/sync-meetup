import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const conn = (otherId: string, unread: boolean) => ({
  otherId, firstEventId: null, createdAt: new Date(), roomId: 'r', lastMessageAt: new Date(), unread,
});
let connections = new Map<string, ReturnType<typeof conn>>();
vi.mock('@/lib/connectionsDb', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/connectionsDb')>()),
  useConnectionsDb: () => ({ connections }),
}));

import BottomNav from '@/components/BottomNav';

describe('Messages icon', () => {
  it('shows how many chats have an unread message', () => {
    connections = new Map([['a', conn('a', true)], ['b', conn('b', true)], ['c', conn('c', false)]]);
    render(<MemoryRouter><BottomNav /></MemoryRouter>);
    expect(screen.getByLabelText('Messages, 2 unread')).toHaveTextContent('2');
  });
  it('shows no badge when everything is read', () => {
    connections = new Map([['c', conn('c', false)]]);
    render(<MemoryRouter><BottomNav /></MemoryRouter>);
    expect(screen.getByLabelText('Messages')).toHaveTextContent('');
  });
});
