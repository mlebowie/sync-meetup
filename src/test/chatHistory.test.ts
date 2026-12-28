import { beforeEach, describe, expect, it, vi } from 'vitest';

const ME = '299357f3-5f50-4781-b465-cb8e4771b3c4';
const ANA = '37308684-44c5-4019-b7da-c4e5d28c3808';
const ROOM = 'beb6ac1e-ce2b-4d7a-834d-50929813066e';

// A tiny stand-in for the database: tables of rows, with .range() paging.
const db = vi.hoisted(() => ({ tables: {} as Record<string, unknown[] | null>, inserted: [] as Record<string, unknown>[], failSave: false, gate: null as Promise<void> | null }));
vi.mock('@/lib/liveEvents', () => ({ fetchEventsByIds: async () => [] }));
vi.mock('@/integrations/supabase/client', () => {
  const query = (table: string) => {
    let range: [number, number] | null = null;
    const q: Record<string, unknown> = {
      select: () => q, eq: () => q, order: () => q,
      range: (a: number, b: number) => { range = [a, b]; return q; },
      insert: (row: Record<string, unknown>) => {
        db.inserted.push(row);
        return { select: () => ({ single: async () => ({ data: { id: 'new', created_at: '2026-12-28T22:00:00Z', ...row }, error: null }) }) };
      },
      upsert: async () => ({ error: db.failSave ? { message: 'no' } : null }),
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) =>
        (table === 'messages' && db.gate ? db.gate : Promise.resolve()).then(() => {
          const rows = db.tables[table];
          return rows === null ? { data: null, error: { message: 'offline' } } : { data: range ? (rows ?? []).slice(range[0], range[1] + 1) : rows ?? [], error: null };
        }).then(ok, no),
    };
    return q;
  };
  const channel = { on: () => channel, subscribe: () => channel };
  return {
    supabase: {
      from: query,
      rpc: async (name: string) => ({ data: name === 'my_chat_rooms' ? [{ room_id: ROOM, other_user_id: ANA, first_name: 'Ana' }] : [], error: null }),
      channel: () => channel, removeChannel: () => undefined,
    },
  };
});

import { __resetConnectionsDb, getConnectionsDb, loadMessagesDb, reactToMessageDb, sendMessageDb, startConnectionsDb } from '@/lib/connectionsDb';
import { groupReactions, mergeHistory, messageTime, quoteText, withReaction } from '@/lib/chatMessages';
import { mediaProblem } from '@/lib/chatMedia';
import { readSampleChats, saveSampleChats } from '@/lib/sampleChats';
import type { ChatMessage } from '@/types/event';

const row = (n: number) => ({ id: `m${n}`, sender_id: n % 2 ? ME : ANA, body: `Message ${n}`, created_at: new Date(Date.UTC(2026, 0, 1) + n * 60_000).toISOString() });
const thread = () => getConnectionsDb().messages[ANA] ?? [];
const msg = (id: string, minute: number, more: Partial<ChatMessage> = {}): ChatMessage =>
  ({ id, authorId: 'me', authorName: '', authorAvatar: '', content: id, type: 'text', timestamp: new Date(2026, 0, 1, 0, minute), ...more });

describe('chat history', () => {
  beforeEach(async () => {
    __resetConnectionsDb();
    Object.assign(db, { inserted: [], failSave: false, gate: null });
    db.tables = { connections: [{ user_a: ME, user_b: ANA, first_event_id: null, created_at: '2026-01-01' }], messages: [row(1), row(2)], message_reactions: [] };
    await startConnectionsDb(ME);
  });

  it('loads every message since the chat started, past the 1,000 per request limit', async () => {
    db.tables.messages = Array.from({ length: 2500 }, (_, i) => row(i));
    await loadMessagesDb(ANA);
    expect(thread()).toHaveLength(2500);
    expect(thread()[0].id).toBe('m0');
    expect(getConnectionsDb().chatStatus[ANA]).toBe('ready');
  });

  it('keeps the whole history and the new message when one is sent while it loads', async () => {
    let open = () => {};
    db.gate = new Promise<void>(r => { open = r; });
    const loading = loadMessagesDb(ANA);
    expect(getConnectionsDb().chatStatus[ANA]).toBe('loading');
    await sendMessageDb(ANA, 'Up for a run?', { replyToId: 'm1' });
    open();
    await loading;
    expect(thread().map(m => m.id)).toEqual(['m1', 'm2', 'new']);
    expect(thread()[2].replyToId).toBe('m1');
  });

  it('says so when the history cannot load, and never drops what is on screen', async () => {
    db.tables.messages = null;
    await loadMessagesDb(ANA);
    expect(getConnectionsDb().chatStatus[ANA]).toBe('error');
    db.tables.messages = [row(1), row(2)];
    await loadMessagesDb(ANA);
    db.tables.messages = null;
    await loadMessagesDb(ANA);
    expect(thread()).toHaveLength(2);
    expect(getConnectionsDb().chatStatus[ANA]).toBe('ready');
  });

  it('shows reactions, saves yours, and undoes one that did not save', async () => {
    db.tables.message_reactions = [{ message_id: 'm1', user_id: ANA, emoji: '❤️' }, { message_id: 'm2', user_id: ME, emoji: null }];
    await loadMessagesDb(ANA);
    expect(thread()[0].reactions).toEqual([{ userId: ANA, emoji: '❤️' }]);
    expect(thread()[1].reactions).toEqual([]);
    await reactToMessageDb(ANA, 'm1', '👍');
    expect(thread()[0].reactions).toHaveLength(2);
    db.failSave = true;
    expect(await reactToMessageDb(ANA, 'm1', '😂')).toBe('no');
    expect(thread()[0].reactions).toContainEqual({ userId: 'me', emoji: '👍' });
  });

  it('sends plain messages without the new columns', async () => {
    await sendMessageDb(ANA, 'Hello');
    expect(db.inserted[0]).toEqual({ room_id: ROOM, sender_id: ME, body: 'Hello' });
  });
});

describe('messages', () => {
  it('stamps the date and time, with the year when it is not this year', () => {
    const now = new Date(2026, 11, 28);
    expect(messageTime(new Date(2026, 11, 28, 22, 16), now)).toBe('28 Dec, 22:16');
    expect(messageTime(new Date(2025, 11, 3, 9, 5), now)).toBe('3 Dec 2025, 09:05');
  });

  it('allows one reaction each and counts the same one from both', () => {
    const both = withReaction(withReaction(withReaction(msg('a', 1), 'me', '👍'), 'me', '❤️'), 'ana', '❤️');
    expect(groupReactions(both, 'me')).toEqual([{ emoji: '❤️', count: 2, mine: true }]);
    expect(withReaction(both, 'me', null).reactions).toEqual([{ userId: 'ana', emoji: '❤️' }]);
  });

  it('merges by time without duplicates', () => {
    expect(mergeHistory([msg('a', 1), msg('b', 3)], [msg('b', 3), msg('c', 2)]).map(m => m.id)).toEqual(['a', 'c', 'b']);
  });

  it('names a photo or video in a quote', () => {
    expect(quoteText(msg('Hi', 1))).toBe('Hi');
    expect(quoteText(msg('x', 1, { content: '', media: { type: 'video' } }))).toBe('Video');
  });

  it('accepts photos and short videos only', () => {
    const file = (name: string, type: string, mb = 1) => ({ name, type, size: mb * 1024 * 1024 });
    expect(mediaProblem(file('a.jpg', 'image/jpeg'))).toBeNull();
    expect(mediaProblem(file('a.HEIC', ''))).toBeNull();
    expect(mediaProblem(file('a.mov', 'video/quicktime', 20))).toBeNull();
    expect(mediaProblem(file('a.mov', 'video/quicktime', 26))).toContain('25MB');
    expect(mediaProblem(file('a.pdf', 'application/pdf'))).toContain('Choose a photo');
  });
});

describe('sample chats', () => {
  it('survive a reload, for their own account only', () => {
    saveSampleChats('me-1', { 7: { withId: '7', messages: [msg('hi', 1), msg('clip', 2, { media: { type: 'video', url: 'blob:x' } })] } });
    const back = readSampleChats('me-1')['7'].messages;
    expect(back[0].timestamp).toEqual(new Date(2026, 0, 1, 0, 1));
    expect(back[1].media).toEqual({ type: 'video' });
    expect(readSampleChats('me-2')).toEqual({});
    expect(readSampleChats(null)).toEqual({});
  });
});
