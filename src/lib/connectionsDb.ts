import { useSyncExternalStore } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import type { ChatMessage, Event, Participant } from '@/types/event';
import { fetchEventsByIds } from '@/lib/liveEvents';
import { mergeHistory, withReaction } from '@/lib/chatMessages';
import { uploadMedia, type PreparedMedia } from '@/lib/chatMedia';

/**
 * Attendance, tags, connections and 1:1 chats for signed-in members, stored in Supabase
 * (migrations 20261203120000_post_event_connections and 20261203121000_connection_chats).
 *
 * A small store outside React so every provider and screen reads the same data. The database
 * enforces the rules (tag only after confirming, signals private, chats only between connections);
 * this file only loads and sends.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Live events and real members have uuid ids; sample events and sample people don't. */
export const isDbId = (id: string | null | undefined): id is string => !!id && UUID.test(id);

export interface DbSignal {
  taggedId: string;
  eventId: string;
  createdAt: Date;
}

export interface DbConnection {
  otherId: string;
  firstEventId: string | null;
  createdAt: Date;
  roomId: string | null;
  lastMessageAt: Date | null;
  unread: boolean;
}

export interface ConnectionsDbState {
  /** Signed-in member's id; null when signed out (everything else is then empty). */
  userId: string | null;
  ready: boolean;
  /** Live event ids the member registered for, and which of them they confirmed or said they missed. */
  attendance: Map<string, { confirmed: boolean; didNotGo?: boolean }>;
  /** Tags the member sent (never the ones they received). */
  signals: DbSignal[];
  /** Mutual tags, keyed by the other person's id. */
  connections: Map<string, DbConnection>;
  /** Messages per connection, keyed by the other person's id. Loaded when a chat is opened. */
  messages: Record<string, ChatMessage[]>;
  /** Whether a chat's full history is here yet. Until then it must not look like an empty chat. */
  chatStatus: Record<string, 'loading' | 'ready' | 'error'>;
  /** Real members we know a name and photo for (connections and co-attendees). */
  people: Map<string, Participant>;
  /** Ended events you registered for whose 72-hour tagging window is open now. */
  toTag: { eventId: string; confirmed: boolean; closesAt: Date; endedAt: Date }[];
  /** Events whose after-event steps you went through to the end (skipping counts): no more reminders. */
  finishedReviews: Set<string>;
  /** Events behind your tags, connections and tagging windows (they may have left the feed). */
  events: Map<string, Event>;
}

const empty = (): ConnectionsDbState => ({
  userId: null,
  ready: false,
  attendance: new Map(),
  signals: [],
  connections: new Map(),
  messages: {},
  chatStatus: {},
  people: new Map(),
  toTag: [],
  finishedReviews: new Set(),
  events: new Map(),
});

let state: ConnectionsDbState = empty();
const listeners = new Set<() => void>();
const set = (patch: Partial<ConnectionsDbState>) => {
  state = { ...state, ...patch };
  listeners.forEach(l => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const getConnectionsDb = () => state;
export const useConnectionsDb = () => useSyncExternalStore(subscribe, getConnectionsDb, getConnectionsDb);

/** How many chats have a message the member hasn't read (for the Messages icon). */
export const unreadChatCount = (s: ConnectionsDbState): number =>
  [...s.connections.values()].filter(c => c.unread).length;


/** A placeholder face for members without a photo: their initial on a warm background. */
const initialAvatar = (name: string) => {
  const letter = (name.trim()[0] ?? '?').toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#EBD3D3"/><text x="48" y="60" font-family="sans-serif" font-size="40" fill="#701C30" text-anchor="middle">${letter}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

export const toPerson = (id: string, firstName: string | null | undefined, photo: string | null | undefined): Participant => {
  const name = (firstName ?? '').trim() || 'SYNC member';
  return { id, name, avatar: photo || initialAvatar(name) };
};

const rememberPeople = (list: Participant[]) => {
  if (!list.length) return;
  const people = new Map(state.people);
  list.forEach(p => people.set(p.id, p));
  set({ people });
};

/** A member we know of, otherwise null. */
export const findPerson = (id: string | null | undefined): Participant | null => {
  if (!id) return null;
  return state.people.get(id) ?? null;
};

interface MessageRow {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
  reply_to_id?: string | null;
  media_path?: string | null;
  media_type?: string | null;
  media_width?: number | null;
  media_height?: number | null;
}

const toMessage = (row: MessageRow): ChatMessage => {
  const author = findPerson(row.sender_id);
  return {
    id: row.id,
    authorId: row.sender_id === state.userId ? 'me' : row.sender_id,
    authorName: author?.name ?? '',
    authorAvatar: author?.avatar ?? '',
    content: row.body,
    type: 'text',
    timestamp: new Date(row.created_at),
    replyToId: row.reply_to_id ?? undefined,
    media: row.media_path
      ? {
          type: row.media_type === 'video' ? 'video' : 'image',
          path: row.media_path,
          width: row.media_width ?? undefined,
          height: row.media_height ?? undefined,
        }
      : undefined,
  };
};

// ── Loading ────────────────────────────────────────────────────────────────

export async function refreshConnectionsDb(): Promise<void> {
  const userId = state.userId;
  if (!userId) return;
  const [att, sig, conn, rooms, due, fin] = await Promise.all([
    supabase.from('attendance').select('event_id, confirmed_at, did_not_go_at').eq('user_id', userId),
    supabase.from('signals').select('tagged_id, event_id, created_at').eq('tagger_id', userId),
    supabase.from('connections').select('user_a, user_b, first_event_id, created_at'),
    supabase.rpc('my_chat_rooms'),
    supabase.rpc('my_events_to_tag'),
    // On its own, so registrations still load if this column isn't there yet.
    supabase.from('attendance').select('event_id, review_finished_at').eq('user_id', userId),
  ]);
  if (state.userId !== userId) return; // signed out meanwhile

  const attendance: ConnectionsDbState['attendance'] = new Map();
  (att.data ?? []).forEach(r => attendance.set(r.event_id, { confirmed: !!r.confirmed_at, didNotGo: !!r.did_not_go_at }));

  const signals: DbSignal[] = (sig.data ?? []).map(r => ({
    taggedId: r.tagged_id,
    eventId: r.event_id,
    createdAt: new Date(r.created_at),
  }));

  const roomByOther = new Map((rooms.data ?? []).map(r => [r.other_user_id, r]));
  const connections = new Map<string, DbConnection>();
  (conn.data ?? []).forEach(c => {
    // Admins can read every connection; keep only the member's own.
    if (c.user_a !== userId && c.user_b !== userId) return;
    const otherId = c.user_a === userId ? c.user_b : c.user_a;
    const room = roomByOther.get(otherId);
    connections.set(otherId, {
      otherId,
      firstEventId: c.first_event_id,
      createdAt: new Date(c.created_at),
      roomId: room?.room_id ?? null,
      lastMessageAt: room?.last_message_at ? new Date(room.last_message_at) : null,
      unread: !!room?.unread,
    });
  });
  rememberPeople((rooms.data ?? []).map(r => toPerson(r.other_user_id, r.first_name, r.photo)));

  const toTag = (due.data ?? []).map(r => ({
    eventId: r.event_id,
    confirmed: r.confirmed,
    closesAt: new Date(r.closes_at),
    endedAt: new Date(r.end_time),
  }));

  // Load the events we need names for and don't have yet (every registration, for past events on the calendar).
  const wanted = new Set<string>([
    ...attendance.keys(),
    ...signals.map(x => x.eventId),
    ...[...connections.values()].map(c => c.firstEventId).filter((id): id is string => !!id),
    ...toTag.map(t => t.eventId),
  ]);
  const missing = [...wanted].filter(id => !state.events.has(id));
  const fetched = await fetchEventsByIds(missing);
  if (state.userId !== userId) return;
  const events = new Map(state.events);
  fetched.forEach(e => events.set(e.id, e));

  set({ attendance, signals, connections, toTag, events, finishedReviews: new Set((fin.data ?? []).filter(r => r.review_finished_at).map(r => r.event_id)), ready: true });
}

let channel: RealtimeChannel | null = null;
let reactionsChannel: RealtimeChannel | null = null;

/** Start for a signed-in member (or stop with null). Called by ConnectionsDbSync on auth changes. */
export async function startConnectionsDb(userId: string | null): Promise<void> {
  if (userId === state.userId) return;
  if (channel) {
    supabase.removeChannel(channel);
    channel = null;
  }
  if (reactionsChannel) {
    supabase.removeChannel(reactionsChannel);
    reactionsChannel = null;
  }
  state = { ...empty(), userId };
  listeners.forEach(l => l());
  if (!userId) return;

  await refreshConnectionsDb();

  // New messages in any of the member's chats (the policy only delivers rooms they belong to).
  let connectedBefore = false;
  channel = supabase
    .channel(`messages-${userId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, payload => {
      const row = payload.new as MessageRow & { room_id: string };
      const conn = [...state.connections.values()].find(c => c.roomId === row.room_id);
      if (!conn) {
        // A chat we don't know yet (a connection made on another device): reload.
        void refreshConnectionsDb();
        return;
      }
      addMessage(conn.otherId, toMessage(row));
      if (row.sender_id !== state.userId) {
        const connections = new Map(state.connections);
        connections.set(conn.otherId, { ...conn, lastMessageAt: new Date(row.created_at), unread: true });
        set({ connections });
      }
    })
    .subscribe(status => {
      if (status !== 'SUBSCRIBED') return;
      // Back online (a locked phone, a lost signal): fetch what arrived meanwhile.
      if (connectedBefore) Object.keys(state.chatStatus).forEach(id => void loadMessagesDb(id));
      connectedBefore = true;
    });

  // Reactions, on a channel of their own so messages never depend on it.
  reactionsChannel = supabase
    .channel(`reactions-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions' }, payload => {
      const row = payload.new as Partial<ReactionRow & { room_id: string }>;
      const conn = [...state.connections.values()].find(c => c.roomId === row.room_id);
      if (conn && row.message_id && row.user_id) setReaction(conn.otherId, row as ReactionRow);
    })
    .subscribe();
}

interface ReactionRow {
  message_id: string;
  user_id: string;
  emoji: string | null;
}

const reactorId = (userId: string) => (userId === state.userId ? 'me' : userId);

const setReaction = (otherId: string, r: ReactionRow) => {
  const list = state.messages[otherId];
  if (!list) return;
  set({
    messages: {
      ...state.messages,
      [otherId]: list.map(m => (m.id === r.message_id ? withReaction(m, reactorId(r.user_id), r.emoji) : m)),
    },
  });
};

const addMessage = (otherId: string, msg: ChatMessage) => {
  const list = state.messages[otherId] ?? [];
  if (list.some(m => m.id === msg.id)) return;
  set({ messages: { ...state.messages, [otherId]: [...list, msg] } });
};

// ── Attendance ─────────────────────────────────────────────────────────────

/**
 * Saves a registration. Returns 'gone' when the event no longer exists in the database
 * (deleted, e.g. a duplicate), so the caller can drop it from the device's list.
 */
export async function registerAttendanceDb(eventId: string): Promise<'gone' | void> {
  const userId = state.userId;
  if (!userId || !isDbId(eventId) || state.attendance.has(eventId)) return;
  const attendance = new Map(state.attendance);
  attendance.set(eventId, { confirmed: false });
  set({ attendance });
  const { error } = await supabase.from('attendance').insert({ user_id: userId, event_id: eventId });
  if (!error || error.code === '23505') return; // saved, or already registered
  if (error.code === '23503') {
    // No such event any more: forget it here without reloading everything.
    const without = new Map(state.attendance);
    without.delete(eventId);
    set({ attendance: without });
    return 'gone';
  }
  await refreshConnectionsDb(); // anything else: put the list back as it was
}

/**
 * Went to a paid event's ticket site from SYNC. Lets the server send one reminder email to mark
 * themselves as going, if they don't (public.due_ticket_reminders()). A repeat click moves the time on.
 */
export async function recordTicketClickDb(eventId: string): Promise<void> {
  const userId = state.userId;
  if (!userId || !isDbId(eventId) || state.attendance.has(eventId)) return;
  await supabase
    .from('ticket_clicks')
    .upsert({ user_id: userId, event_id: eventId, clicked_at: new Date().toISOString() }, { onConflict: 'user_id,event_id' });
}

export async function unregisterAttendanceDb(eventId: string): Promise<void> {
  const userId = state.userId;
  if (!userId || !isDbId(eventId)) return;
  const current = state.attendance.get(eventId);
  if (!current || current.confirmed) return; // confirmed attendance stays (the database keeps it too)
  const attendance = new Map(state.attendance);
  attendance.delete(eventId);
  set({ attendance });
  await supabase.from('attendance').delete().eq('user_id', userId).eq('event_id', eventId);
}

/** "I made it": opens tagging for this event. Returns the reason when the database refuses. */
export async function confirmAttendanceDb(eventId: string): Promise<string | null> {
  if (!state.userId || !isDbId(eventId)) return 'Sign in to tag people from this event.';
  if (state.attendance.get(eventId)?.confirmed) return null;
  if (!state.attendance.has(eventId)) await registerAttendanceDb(eventId);
  const { error } = await supabase.rpc('confirm_attendance', { p_event_id: eventId });
  if (error) return error.message;
  const attendance = new Map(state.attendance);
  attendance.set(eventId, { confirmed: true });
  set({ attendance });
  return null;
}

/**
 * "I didn't go": marks the registration so no more tag reminders come for this event.
 * Returns a problem to show, or null.
 */
export async function declineAttendanceDb(eventId: string): Promise<string | null> {
  if (!state.userId || !isDbId(eventId)) return null;
  const { error } = await supabase.rpc('decline_attendance', { p_event_id: eventId });
  if (error) return error.message;
  const attendance = new Map(state.attendance);
  attendance.set(eventId, { confirmed: false, didNotGo: true });
  set({ attendance, toTag: state.toTag.filter(t => t.eventId !== eventId) });
  return null;
}

const FINISHED_KEY = 'sync.reviewFinished.v1';

/** Finished on this device, kept per account: covers a save that failed, and events without an account. */
const finishedHere = (): string[] => {
  try {
    return JSON.parse(window.localStorage.getItem(FINISHED_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
};
const finishedKey = (eventId: string) => `${state.userId ?? 'guest'}:${eventId}`;

/** The member reached the end of the after-event steps for this event, so nothing asks about it again. */
export const isReviewFinished = (eventId: string): boolean =>
  state.finishedReviews.has(eventId) || finishedHere().includes(finishedKey(eventId));

/** End of the after-event steps: stops the reminders in the app, and the emails and pushes. */
export async function finishReviewDb(eventId: string): Promise<void> {
  try {
    const key = finishedKey(eventId);
    window.localStorage.setItem(FINISHED_KEY, JSON.stringify([key, ...finishedHere().filter(k => k !== key)].slice(0, 50)));
  } catch {
    // Storage blocked: the account keeps it.
  }
  set({ finishedReviews: new Set(state.finishedReviews).add(eventId) });
  if (!state.userId || !isDbId(eventId)) return;
  const { error } = await supabase.rpc('finish_event_review', { p_event_id: eventId });
  if (error) console.warn('Finished review not saved to the account:', error.message);
}

// ── Tagging ────────────────────────────────────────────────────────────────

/** Other confirmed attendees you can tag (empty until you've confirmed, or outside the 72 hours). */
export async function loadTaggablePeople(eventId: string): Promise<Participant[]> {
  if (!state.userId || !isDbId(eventId)) return [];
  const { data, error } = await supabase.rpc('get_taggable_attendees', { p_event_id: eventId });
  if (error || !data) return [];
  const people = data.map(r => toPerson(r.user_id, r.first_name, r.avatar_url));
  rememberPeople(people);
  return people;
}

/** Sends private tags. Returns the ids that are now connections (they had already tagged you). */
export async function sendTagsDb(eventId: string, taggedIds: string[]): Promise<{ mutual: string[]; error: string | null }> {
  const userId = state.userId;
  if (!userId) return { mutual: [], error: 'Sign in to tag people.' };
  const fresh = taggedIds.filter(id => isDbId(id) && !state.signals.some(s => s.taggedId === id && s.eventId === eventId));
  let error: string | null = null;
  if (fresh.length) {
    const res = await supabase
      .from('signals')
      .insert(fresh.map(id => ({ tagger_id: userId, tagged_id: id, event_id: eventId })));
    if (res.error && res.error.code !== '23505') error = res.error.message;
  }
  await refreshConnectionsDb();
  return { mutual: taggedIds.filter(id => state.connections.has(id)), error };
}

// ── Removing a connection ──────────────────────────────────────────────────

/**
 * Removes a connection: the chat closes for both people and both sides' tags of each other are
 * withdrawn. With `noRematch`, the two are also kept apart from then on (no tags, not in each
 * other's lists, never paired at matched events). The other person is not told.
 */
export async function removeConnectionDb(otherId: string, noRematch: boolean): Promise<string | null> {
  if (!state.userId || !isDbId(otherId)) return 'Sign in to manage your connections.';
  const { error } = await supabase.rpc('remove_connection', { p_other_id: otherId, p_no_rematch: noRematch });
  if (error) return error.message;
  const messages = { ...state.messages };
  delete messages[otherId];
  const chatStatus = { ...state.chatStatus };
  delete chatStatus[otherId];
  set({ messages, chatStatus });
  await refreshConnectionsDb();
  return null;
}

export interface MatchBlock {
  person: Participant;
  since: Date;
}

/** People the member asked not to be matched with. */
export async function loadMatchBlocksDb(): Promise<MatchBlock[]> {
  if (!state.userId) return [];
  const { data, error } = await supabase.rpc('my_match_blocks');
  if (error || !data) return [];
  return data.map(r => ({ person: toPerson(r.user_id, r.first_name, r.photo), since: new Date(r.created_at) }));
}

/** Lifts a "don't match us again". It doesn't bring the connection back. */
export async function allowRematchDb(otherId: string): Promise<string | null> {
  if (!state.userId || !isDbId(otherId)) return 'Sign in to manage your connections.';
  const { error } = await supabase.rpc('allow_rematch', { p_other_id: otherId });
  return error ? error.message : null;
}

/**
 * Events this week from the interests you and a connection share, soonest first. The database
 * compares them and returns events only, so neither of you sees what the other picked.
 */
export async function loadSharedPlanEventIds(otherId: string): Promise<string[]> {
  if (!state.userId || !isDbId(otherId)) return [];
  const { data, error } = await supabase.rpc('shared_plan_events', { p_other_id: otherId });
  return error || !data ? [] : data.map(r => r.event_id);
}

// ── Chat ───────────────────────────────────────────────────────────────────

const PAGE = 1000;

/** Every row, a page at a time (the database returns at most 1,000 per request). Null if any page fails. */
async function allPages<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[] | null> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error || !data) return null;
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

const setChatStatus = (otherId: string, status: 'loading' | 'ready' | 'error') =>
  set({ chatStatus: { ...state.chatStatus, [otherId]: status } });

/** Loads a chat's whole history, from the first message, with its reactions. */
export async function loadMessagesDb(otherId: string): Promise<void> {
  const userId = state.userId;
  const roomId = state.connections.get(otherId)?.roomId;
  if (!roomId) return;
  const wasReady = state.chatStatus[otherId] === 'ready';
  if (!wasReady) setChatStatus(otherId, 'loading');
  const [rows, reactions] = await Promise.all([
    allPages<MessageRow>((from, to) =>
      supabase.from('messages').select('*').eq('room_id', roomId).order('created_at').order('id').range(from, to)),
    allPages<ReactionRow>((from, to) =>
      supabase.from('message_reactions').select('message_id, user_id, emoji').eq('room_id', roomId)
        .order('message_id').order('user_id').range(from, to)),
  ]);
  if (state.userId !== userId) return; // signed out meanwhile
  if (!rows) {
    if (!wasReady) setChatStatus(otherId, 'error');
    return;
  }
  const onScreen = state.messages[otherId] ?? [];
  const byMessage = new Map<string, ReactionRow[]>();
  reactions?.forEach(r => byMessage.set(r.message_id, [...(byMessage.get(r.message_id) ?? []), r]));
  const loaded = rows.map(row => {
    // Reactions didn't load: keep the ones already showing.
    if (!reactions) return { ...toMessage(row), reactions: onScreen.find(m => m.id === row.id)?.reactions };
    return (byMessage.get(row.id) ?? []).reduce((m, r) => withReaction(m, reactorId(r.user_id), r.emoji), toMessage(row));
  });
  set({
    messages: { ...state.messages, [otherId]: mergeHistory(loaded, onScreen) },
    chatStatus: { ...state.chatStatus, [otherId]: 'ready' },
  });
}

export async function sendMessageDb(
  otherId: string,
  body: string,
  extra: { replyToId?: string; media?: PreparedMedia } = {},
): Promise<string | null> {
  const userId = state.userId;
  const roomId = state.connections.get(otherId)?.roomId;
  const text = body.trim().slice(0, 2000);
  if (!userId || !roomId || (!text && !extra.media)) return 'This chat is not available.';
  let mediaPath: string | null = null;
  if (extra.media) {
    try {
      mediaPath = await uploadMedia(roomId, extra.media);
    } catch (e) {
      return e instanceof Error ? e.message : 'Your file did not send.';
    }
  }
  const { data, error } = await supabase
    .from('messages')
    .insert({
      room_id: roomId,
      sender_id: userId,
      body: text,
      ...(extra.replyToId && { reply_to_id: extra.replyToId }),
      ...(extra.media && {
        media_path: mediaPath,
        media_type: extra.media.type,
        media_width: extra.media.width ?? null,
        media_height: extra.media.height ?? null,
      }),
    })
    .select('*')
    .single();
  if (error || !data) return error?.message ?? 'Your message did not send.';
  addMessage(otherId, toMessage(data));
  return null;
}

/** Sets, replaces or (with null) takes back your reaction. Shows at once; undone if it doesn't save. */
export async function reactToMessageDb(otherId: string, messageId: string, emoji: string | null): Promise<string | null> {
  const userId = state.userId;
  const roomId = state.connections.get(otherId)?.roomId;
  if (!userId || !roomId) return 'This chat is not available.';
  const before = state.messages[otherId]?.find(m => m.id === messageId)?.reactions?.find(r => r.userId === 'me')?.emoji ?? null;
  setReaction(otherId, { message_id: messageId, user_id: userId, emoji });
  const { error } = await supabase
    .from('message_reactions')
    .upsert(
      { message_id: messageId, room_id: roomId, user_id: userId, emoji, updated_at: new Date().toISOString() },
      { onConflict: 'message_id,user_id' },
    );
  if (!error) return null;
  setReaction(otherId, { message_id: messageId, user_id: userId, emoji: before });
  return error.message;
}

export async function markChatReadDb(otherId: string): Promise<void> {
  const userId = state.userId;
  const conn = state.connections.get(otherId);
  if (!userId || !conn?.roomId || !conn.unread) return;
  const connections = new Map(state.connections);
  connections.set(otherId, { ...conn, unread: false });
  set({ connections });
  await supabase
    .from('chat_room_members')
    .update({ last_read_at: new Date().toISOString() })
    .eq('room_id', conn.roomId)
    .eq('user_id', userId);
}

/** For tests: reset the store. */
export const __resetConnectionsDb = () => {
  state = empty();
  listeners.forEach(l => l());
};

// ── Reminder to tag ────────────────────────────────────────────────────────

const DISMISSED_KEY = 'sync.tagReminderDismissed.v1';

/** Events where the member answered "No one this time" (on this device): stop reminding. */
export const dismissedTagReminders = (): string[] => {
  try {
    return JSON.parse(window.localStorage.getItem(DISMISSED_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
};

export const dismissTagReminder = (eventId: string) => {
  try {
    const list = dismissedTagReminders().filter(id => id !== eventId);
    window.localStorage.setItem(DISMISSED_KEY, JSON.stringify([eventId, ...list].slice(0, 50)));
  } catch {
    // Storage blocked: the card simply shows again next time.
  }
  set({ toTag: [...state.toTag] }); // re-render the home card
};

/** "2 days left", "5 hours left", "Less than an hour left". */
export const timeLeftLabel = (closesAt: Date, now = Date.now()): string => {
  const hours = (closesAt.getTime() - now) / 3_600_000;
  if (hours < 1) return 'Less than an hour left';
  if (hours < 24) {
    const h = Math.floor(hours);
    return `${h} ${h === 1 ? 'hour' : 'hours'} left`;
  }
  const d = Math.floor(hours / 24);
  return `${d} ${d === 1 ? 'day' : 'days'} left`;
};

export type DueReflection = ConnectionsDbState['toTag'][number] & { needsRating: boolean; needsTags: boolean };

/**
 * Events to remind the member about while their 72 hours are open, the one closing soonest first.
 * An event stays until both parts are done: a rating saved, and someone tagged (or "No one this
 * time"), or the member went through to the end, skipping or not. Closing halfway keeps the reminder.
 */
export const dueReflections = (
  s: Pick<ConnectionsDbState, 'toTag' | 'signals'>,
  isRated: (eventId: string) => boolean,
  now = Date.now(),
  dismissed: string[] = dismissedTagReminders(),
  isFinished: (eventId: string) => boolean = isReviewFinished,
): DueReflection[] =>
  s.toTag
    .filter(t => t.closesAt.getTime() > now && !isFinished(t.eventId))
    .map(t => ({
      ...t,
      needsRating: !isRated(t.eventId),
      needsTags: !s.signals.some(x => x.eventId === t.eventId) && !dismissed.includes(t.eventId),
    }))
    .filter(t => t.needsRating || t.needsTags)
    .sort((a, b) => a.closesAt.getTime() - b.closesAt.getTime());
