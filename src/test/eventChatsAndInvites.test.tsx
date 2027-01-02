import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const EVENT = '8ad43fcb-1636-48e8-81cb-8a30c8cda12d';
const ME = '11111111-1111-4111-8111-111111111111';
const ANA = '22222222-2222-4222-8222-222222222222';
const BEA = '33333333-3333-4333-8333-333333333333';

const h = vi.hoisted(() => ({ rpc: vi.fn(), insert: vi.fn(), handlers: {} as Record<string, (p: unknown) => void> }));
vi.mock('@/integrations/supabase/client', () => {
  const channel = {
    on: (_: string, f: { table: string }, cb: (p: unknown) => void) => { h.handlers[f.table] = cb; return channel; },
    subscribe: () => channel,
  };
  return {
    supabase: {
      rpc: h.rpc,
      channel: () => channel,
      removeChannel: vi.fn(),
      from: () => ({ insert: (row: unknown) => ({ select: () => ({ single: () => h.insert(row) }) }) }),
    },
  };
});
vi.mock('@/lib/liveEvents', () => ({ fetchEventsByIds: async () => [], rowToEvent: vi.fn() }));

import { getEventChatsDb, loadEventChat, mergeMessages, openEventChat, refreshEventChats, sendEventMessage, startEventChats, unreadEventChatCount } from '@/lib/eventChatsDb';
import { getEventInvitesDb, groupReceived, refreshEventInvites, startEventInvites } from '@/lib/eventInvitesDb';
import { InvitesProvider, useInvites } from '@/context/InvitesContext';
import { buildInvitePush } from '../../supabase/functions/send-tag-reminders/push';

const answers: Record<string, unknown> = {};
const row = (id: string, sender: string, body: string, at: string) => ({ id, event_id: EVENT, sender_id: sender, first_name: 'Ana', photo: null, kind: 'text', body, created_at: at });

beforeEach(() => {
  startEventChats(null);
  startEventInvites(null);
  localStorage.clear();
  Object.keys(answers).forEach(k => delete answers[k]);
  answers.my_event_chats = [{ event_id: EVENT, closes_at: '2027-01-10T00:00:00Z', last_message_at: null, unread: false }];
  answers.event_chat_messages = [];
  h.rpc.mockReset().mockImplementation(async (name: string) => ({ data: answers[name] ?? [], error: null }));
  h.insert.mockReset();
});

describe('event group chats', () => {
  it('shows messages other attendees sent, with their name', async () => {
    answers.event_chat_messages = [row('m1', ANA, 'See you there', '2027-01-01T10:00:00Z')];
    startEventChats(ME);
    await loadEventChat(EVENT);
    expect(getEventChatsDb().messages[EVENT]).toMatchObject([{ authorId: ANA, authorName: 'Ana', content: 'See you there' }]);
  });

  it('marks a chat unread when a message arrives, but not while it is open', async () => {
    startEventChats(ME);
    await loadEventChat(EVENT);
    h.handlers.event_messages({ new: row('m2', ANA, 'Hi', '2027-01-01T11:00:00Z') });
    expect(unreadEventChatCount(getEventChatsDb())).toBe(1);
    const close = openEventChat(EVENT);
    await waitFor(() => expect(unreadEventChatCount(getEventChatsDb())).toBe(0));
    h.handlers.event_messages({ new: row('m3', ANA, 'Again', '2027-01-01T11:01:00Z') });
    expect(unreadEventChatCount(getEventChatsDb())).toBe(0);
    close();
  });

  it('says when a message did not send, and shows a sent one once', async () => {
    startEventChats(ME);
    await loadEventChat(EVENT);
    h.insert.mockResolvedValueOnce({ data: null, error: { message: 'no' } });
    expect(await sendEventMessage(EVENT, 'Hello')).toBe(false);
    expect(getEventChatsDb().messages[EVENT]).toEqual([]);
    const saved = row('m4', ME, 'Hello', '2027-01-01T12:00:00Z');
    h.insert.mockResolvedValueOnce({ data: saved, error: null });
    expect(await sendEventMessage(EVENT, 'Hello')).toBe(true);
    h.handlers.event_messages({ new: saved });
    expect(getEventChatsDb().messages[EVENT]).toHaveLength(1);
    expect(getEventChatsDb().messages[EVENT][0].authorId).toBe('me');
  });

  it('drops a chat from the device once the database no longer lists it', async () => {
    startEventChats(ME);
    await loadEventChat(EVENT);
    answers.my_event_chats = [];
    await refreshEventChats();
    expect(getEventChatsDb().messages[EVENT]).toBeUndefined();
  });

  it('keeps messages in order without repeats', () => {
    const m = (id: string, t: number) => ({ id, authorId: 'x', authorName: '', authorAvatar: '', content: '', type: 'text' as const, timestamp: new Date(t) });
    expect(mergeMessages([m('b', 2)], [m('a', 1), m('b', 2)]).map(x => x.id)).toEqual(['a', 'b']);
  });
});

describe('invites', () => {
  const Buttons = () => {
    const { invite, getInvited, getAccepted } = useInvites();
    return (
      <>
        <button onClick={() => void invite(EVENT, [ANA, 'sample-1'])}>go</button>
        <p>invited {getInvited(EVENT).join()}</p>
        <p>going {getAccepted(EVENT).join()}</p>
      </>
    );
  };

  it('sends real people through the database and keeps sample people on the device', async () => {
    startEventInvites(ME);
    answers.send_event_invites = [ANA];
    answers.my_sent_invites = [{ event_id: EVENT, invitee_id: ANA, accepted: true }];
    render(<MemoryRouter><InvitesProvider><Buttons /></InvitesProvider></MemoryRouter>);
    fireEvent.click(screen.getByText('go'));
    await waitFor(() => expect(screen.getByText(`going ${ANA}`)).toBeInTheDocument());
    expect(h.rpc).toHaveBeenCalledWith('send_event_invites', { p_event_id: EVENT, p_user_ids: [ANA] });
    expect(screen.getByText(`invited sample-1,${ANA}`)).toBeInTheDocument();
  });

  it('puts several invites to one event together', async () => {
    const rows = [{ event_id: EVENT, inviter_id: ANA, created_at: '2027-01-02T10:00:00Z' }, { event_id: EVENT, inviter_id: BEA, created_at: '2027-01-01T10:00:00Z' }];
    expect(groupReceived(rows)).toEqual([{ eventId: EVENT, inviterIds: [ANA, BEA], at: new Date('2027-01-02T10:00:00Z') }]);
    startEventInvites(ME);
    answers.my_event_invites = rows.map(r => ({ ...r, first_name: 'Ana', photo: null }));
    await refreshEventInvites();
    expect(getEventInvitesDb().received).toHaveLength(1);
  });

  it('words the push without anything private', () => {
    expect(buildInvitePush({ event_id: EVENT, event_title: 'Life drawing', starts_label: 'Thursday 7 January, 18:30', inviter_first_name: 'Ana' })).toEqual({
      title: 'Ana invited you to Life drawing',
      body: 'Thursday 7 January, 18:30. Tap to see the event.',
      url: `/?event=${EVENT}`,
    });
  });
});
