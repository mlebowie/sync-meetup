import { useSyncExternalStore } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { mockParticipants } from '@/data/mockData';
import type { ChatMessage, Event, Participant } from '@/types/event';
import { fetchEventsByIds } from '@/lib/liveEvents';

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
  /** Live event ids the member registered for, and which of them they confirmed. */
  attendance: Map<string, { confirmed: boolean }>;
  /** Tags the member sent (never the ones they received). */
  signals: DbSignal[];
  /** Mutual tags, keyed by the other person's id. */
  connections: Map<string, DbConnection>;
  /** Messages per connection, keyed by the other person's id. Loaded when a chat is opened. */
  messages: Record<string, ChatMessage[]>;
  /** Real members we know a name and photo for (connections and co-attendees). */
  people: Map<string, Participant>;
  /** Ended events you registered for whose 72-hour tagging window is open now. */
  toTag: { eventId: string; confirmed: boolean; closesAt: Date; endedAt: Date }[];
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
  people: new Map(),
  toTag: [],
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
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#F6E2CF"/><text x="48" y="60" font-family="sans-serif" font-size="40" fill="#974B35" text-anchor="middle">${letter}</text></svg>`;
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

/** A real member if we know them, otherwise a sample person (admin test mode), otherwise null. */
export const findPerson = (id: string | null | undefined): Participant | null => {
  if (!id) return null;
  return state.people.get(id) ?? mockParticipants.find(p => p.id === id) ?? null;
};

const toMessage = (row: { id: string; sender_id: string; body: string; created_at: string }): ChatMessage => {
  const author = findPerson(row.sender_id);
  return {
    id: row.id,
    authorId: row.sender_id === state.userId ? 'me' : row.sender_id,
    authorName: author?.name ?? '',
    authorAvatar: author?.avatar ?? '',
    content: row.body,
    type: 'text',
    timestamp: new Date(row.created_at),
  };
};

// ── Loading ────────────────────────────────────────────────────────────────

export async function refreshConnectionsDb(): Promise<void> {
  const userId = state.userId;
  if (!userId) return;
  const [att, sig, conn, rooms, due] = await Promise.all([
    supabase.from('attendance').select('event_id, confirmed_at').eq('user_id', userId),
    supabase.from('signals').select('tagged_id, event_id, created_at').eq('tagger_id', userId),
    supabase.from('connections').select('user_a, user_b, first_event_id, created_at'),
    supabase.rpc('my_chat_rooms'),
    supabase.rpc('my_events_to_tag'),
  ]);
  if (state.userId !== userId) return; // signed out meanwhile

  const attendance = new Map<string, { confirmed: boolean }>();
  (att.data ?? []).forEach(r => attendance.set(r.event_id, { confirmed: !!r.confirmed_at }));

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

  // Load the events we need names for and don't have yet.
  const wanted = new Set<string>([
    ...signals.map(x => x.eventId),
    ...[...connections.values()].map(c => c.firstEventId).filter((id): id is string => !!id),
    ...toTag.map(t => t.eventId),
  ]);
  const missing = [...wanted].filter(id => !state.events.has(id));
  const fetched = await fetchEventsByIds(missing);
  if (state.userId !== userId) return;
  const events = new Map(state.events);
  fetched.forEach(e => events.set(e.id, e));

  set({ attendance, signals, connections, toTag, events, ready: true });
}

let channel: RealtimeChannel | null = null;

/** Start for a signed-in member (or stop with null). Called by ConnectionsDbSync on auth changes. */
export async function startConnectionsDb(userId: string | null): Promise<void> {
  if (userId === state.userId) return;
  if (channel) {
    supabase.removeChannel(channel);
    channel = null;
  }
  state = { ...empty(), userId };
  listeners.forEach(l => l());
  if (!userId) return;

  await refreshConnectionsDb();

  // New messages in any of the member's chats (the policy only delivers rooms they belong to).
  channel = supabase
    .channel(`messages-${userId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, payload => {
      const row = payload.new as { id: string; room_id: string; sender_id: string; body: string; created_at: string };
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
    .subscribe();
}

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
  set({ toTag: state.toTag.filter(t => t.eventId !== eventId) });
  return null;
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
  set({ messages });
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

export async function loadMessagesDb(otherId: string): Promise<void> {
  const roomId = state.connections.get(otherId)?.roomId;
  if (!roomId) return;
  const { data } = await supabase
    .from('messages')
    .select('id, sender_id, body, created_at')
    .eq('room_id', roomId)
    .order('created_at', { ascending: true })
    .limit(500);
  if (!data) return;
  set({ messages: { ...state.messages, [otherId]: data.map(toMessage) } });
}

export async function sendMessageDb(otherId: string, body: string): Promise<string | null> {
  const userId = state.userId;
  const roomId = state.connections.get(otherId)?.roomId;
  const text = body.trim().slice(0, 2000);
  if (!userId || !roomId || !text) return 'This chat is not available.';
  const { data, error } = await supabase
    .from('messages')
    .insert({ room_id: roomId, sender_id: userId, body: text })
    .select('id, sender_id, body, created_at')
    .single();
  if (error || !data) return error?.message ?? 'Your message did not send.';
  addMessage(otherId, toMessage(data));
  return null;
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

/**
 * The event to remind the member about: tagging still open, nobody tagged from it yet. When there
 * are several, the one closing soonest.
 */
export const dueTagReminder = (
  s: Pick<ConnectionsDbState, 'toTag' | 'signals'>,
  now = Date.now(),
  dismissed: string[] = dismissedTagReminders(),
): ConnectionsDbState['toTag'][number] | null =>
  s.toTag
    .filter(t => t.closesAt.getTime() > now && !s.signals.some(x => x.eventId === t.eventId) && !dismissed.includes(t.eventId))
    .sort((a, b) => a.closesAt.getTime() - b.closesAt.getTime())[0] ?? null;
