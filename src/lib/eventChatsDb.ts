import { useSyncExternalStore } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { findPerson, onAttendanceSaved, rememberPeople, toPerson } from '@/lib/connectionsDb';
import { fetchEventsByIds } from '@/lib/liveEvents';
import type { ChatMessage, Event } from '@/types/event';

/**
 * Group chats of the events a member is registered for, stored in Supabase
 * (migration 20261229100000_event_chats_and_invites). The database decides who can read and write,
 * and closes each chat 48 hours after the event ends.
 */
export interface EventChat {
  eventId: string;
  closesAt: Date;
  lastMessageAt: Date | null;
  unread: boolean;
}

export interface EventChatsState {
  userId: string | null;
  chats: Map<string, EventChat>;
  /** Loaded when a chat is opened. */
  messages: Record<string, ChatMessage[]>;
  status: Record<string, 'loading' | 'ready' | 'error'>;
  /** The chats' events (a past event may have left the feed). */
  events: Map<string, Event>;
}

const empty = (userId: string | null = null): EventChatsState => ({ userId, chats: new Map(), messages: {}, status: {}, events: new Map() });
let state = empty();
/** The chat on screen now: what arrives in it is read straight away. */
let openChat: string | null = null;
const listeners = new Set<() => void>();
const set = (patch: Partial<EventChatsState>) => {
  state = { ...state, ...patch };
  listeners.forEach(l => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const getEventChatsDb = () => state;
export const useEventChatsDb = () => useSyncExternalStore(subscribe, getEventChatsDb, getEventChatsDb);

/** Group chats with something new, for the Messages icon. */
export const unreadEventChatCount = (s: EventChatsState): number => [...s.chats.values()].filter(c => c.unread).length;

interface Row {
  id: string;
  sender_id: string;
  kind: string;
  body: string;
  created_at: string;
}

const toMessage = (row: Row): ChatMessage => {
  const author = findPerson(row.sender_id);
  return {
    id: row.id,
    authorId: row.sender_id === state.userId ? 'me' : row.sender_id,
    authorName: author?.name ?? 'SYNC member',
    authorAvatar: author?.avatar ?? '',
    content: row.body,
    type: row.kind === 'meme' ? 'meme' : 'text',
    timestamp: new Date(row.created_at),
  };
};

/** Adds messages without repeating any, oldest first. */
export const mergeMessages = (a: ChatMessage[], b: ChatMessage[]): ChatMessage[] =>
  [...new Map([...a, ...b].map(m => [m.id, m])).values()].sort((x, y) => x.timestamp.getTime() - y.timestamp.getTime());

const patchChat = (eventId: string, patch: Partial<EventChat>) => {
  const chat = state.chats.get(eventId);
  if (chat) set({ chats: new Map(state.chats).set(eventId, { ...chat, ...patch }) });
};

export async function refreshEventChats(): Promise<void> {
  const userId = state.userId;
  if (!userId) return;
  const { data, error } = await supabase.rpc('my_event_chats');
  if (error || !data || state.userId !== userId) return;
  const chats = new Map(data.map(r => [r.event_id, {
    eventId: r.event_id,
    closesAt: new Date(r.closes_at),
    lastMessageAt: r.last_message_at ? new Date(r.last_message_at) : null,
    unread: r.unread && r.event_id !== openChat,
  }]));
  // A cancelled registration or a closed chat leaves nothing behind on this device.
  const keep = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([id]) => chats.has(id))) as Record<string, T>;
  set({ chats, messages: keep(state.messages), status: keep(state.status) });
  const fetched = await fetchEventsByIds([...chats.keys()].filter(id => !state.events.has(id)));
  if (state.userId !== userId || !fetched.length) return;
  const events = new Map(state.events);
  fetched.forEach(e => events.set(e.id, e));
  set({ events });
}

export async function loadEventChat(eventId: string): Promise<void> {
  const userId = state.userId;
  if (!userId) return;
  if (state.status[eventId] !== 'ready') set({ status: { ...state.status, [eventId]: 'loading' } });
  if (!state.chats.has(eventId)) await refreshEventChats(); // just registered
  const { data, error } = await supabase.rpc('event_chat_messages', { p_event_id: eventId });
  if (state.userId !== userId) return;
  if (error || !data || !state.chats.has(eventId)) {
    if (state.status[eventId] !== 'ready') set({ status: { ...state.status, [eventId]: 'error' } });
    return;
  }
  rememberPeople(data.filter(r => r.sender_id !== userId).map(r => toPerson(r.sender_id, r.first_name, r.photo)));
  set({
    messages: { ...state.messages, [eventId]: mergeMessages(state.messages[eventId] ?? [], data.map(toMessage)) },
    status: { ...state.status, [eventId]: 'ready' },
  });
}

const markRead = (eventId: string) => {
  patchChat(eventId, { unread: false });
  void supabase.rpc('mark_event_chat_read', { p_event_id: eventId }).then(() => undefined);
};

/** The chat came on screen. Returns what to call when it closes. */
export function openEventChat(eventId: string): () => void {
  openChat = eventId;
  void loadEventChat(eventId).then(() => {
    if (openChat === eventId) markRead(eventId);
  });
  return () => {
    if (openChat === eventId) openChat = null;
  };
}

/** Sends to everyone registered. False when it didn't send. */
export async function sendEventMessage(eventId: string, body: string, kind: 'text' | 'meme' = 'text'): Promise<boolean> {
  const text = body.trim().slice(0, 2000);
  if (!state.userId || !text) return false;
  const { data, error } = await supabase
    .from('event_messages')
    .insert({ event_id: eventId, kind, body: text })
    .select('*')
    .single();
  if (error || !data) return false;
  addMessage(eventId, data);
  return true;
}

const addMessage = (eventId: string, row: Row) => {
  set({ messages: { ...state.messages, [eventId]: mergeMessages(state.messages[eventId] ?? [], [toMessage(row)]) } });
  patchChat(eventId, { lastMessageAt: new Date(row.created_at) });
};

const onNewMessage = (row: Row & { event_id: string }) => {
  if (row.sender_id !== state.userId && !findPerson(row.sender_id)) void loadEventChat(row.event_id); // brings their name
  else if (state.status[row.event_id] === 'ready') addMessage(row.event_id, row);
  if (!state.chats.has(row.event_id)) void refreshEventChats();
  else patchChat(row.event_id, { lastMessageAt: new Date(row.created_at) });
  if (row.sender_id === state.userId) return;
  if (openChat === row.event_id) markRead(row.event_id);
  else patchChat(row.event_id, { unread: true });
};

let channel: RealtimeChannel | null = null;

/** Start for a signed-in member, or stop with null. Called by ConnectionsDbSync. */
export function startEventChats(userId: string | null): void {
  if (userId === state.userId) return;
  if (channel) supabase.removeChannel(channel);
  channel = null;
  state = empty(userId);
  listeners.forEach(l => l());
  if (!userId) return;
  channel = supabase
    .channel(`event-messages-${userId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'event_messages' }, p =>
      onNewMessage(p.new as Row & { event_id: string }))
    .subscribe(status => {
      if (status !== 'SUBSCRIBED') return;
      // Also after a lost connection: fetch what arrived meanwhile.
      void refreshEventChats();
      Object.keys(state.status).forEach(id => void loadEventChat(id));
    });
  void refreshEventChats();
}

// Registering opens the event's chat; cancelling closes it.
onAttendanceSaved(() => void refreshEventChats());
