import { useSyncExternalStore } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

/**
 * The signed-in member's notifications (migration 20261214170000_notifications_and_push), live.
 * The bell shows the unread ones. The same rows are pushed to phones by the send-push function.
 */

export type NotificationKind = 'tag_reminder' | 'review_and_tag' | 'host_message';

export interface DbNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  url: string;
  eventId: string | null;
  readAt: Date | null;
  createdAt: Date;
}

interface Row {
  id: string;
  kind: string;
  title: string;
  body: string;
  url: string;
  event_id: string | null;
  read_at: string | null;
  created_at: string;
}

export const toNotification = (r: Row): DbNotification => ({
  id: r.id,
  kind: (['tag_reminder', 'review_and_tag', 'host_message'].includes(r.kind) ? r.kind : 'host_message') as NotificationKind,
  title: r.title,
  body: r.body,
  url: r.url,
  eventId: r.event_id,
  readAt: r.read_at ? new Date(r.read_at) : null,
  createdAt: new Date(r.created_at),
});

/** Newest first, one copy per id. */
export const mergeNotifications = (list: DbNotification[], incoming: DbNotification[]): DbNotification[] => {
  const byId = new Map(list.map((n) => [n.id, n]));
  incoming.forEach((n) => byId.set(n.id, n));
  return [...byId.values()].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
};

interface State {
  userId: string | null;
  items: DbNotification[];
}

let state: State = { userId: null, items: [] };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const getState = () => state;
export const useNotificationsDb = () => useSyncExternalStore(subscribe, getState, getState);

const COLUMNS = 'id, kind, title, body, url, event_id, read_at, created_at';
let channel: RealtimeChannel | null = null;

async function load(userId: string) {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from('notifications')
    .select(COLUMNS)
    .eq('user_id', userId)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error || state.userId !== userId) return;
  set({ items: mergeNotifications(state.items, (data ?? []).map((r) => toNotification(r as Row))) });
}

/** Start for a signed-in member (or stop with null). Called by ConnectionsDbSync on auth changes. */
export async function startNotificationsDb(userId: string | null): Promise<void> {
  if (userId === state.userId) return;
  if (channel) {
    supabase.removeChannel(channel);
    channel = null;
  }
  set({ userId, items: [] });
  if (!userId) return;
  await load(userId);
  if (state.userId !== userId) return;
  channel = supabase
    .channel(`notifications-${userId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
      (payload) => {
        if (payload.eventType === 'DELETE') return;
        set({ items: mergeNotifications(state.items, [toNotification(payload.new as Row)]) });
      },
    )
    .subscribe((status) => {
      // Back online after a gap: pick up anything missed.
      if (status === 'SUBSCRIBED') void load(userId);
    });
}

/** Marks notifications read (the bell and other devices update through Realtime too). */
export async function markNotificationsRead(ids: string[]): Promise<void> {
  const unread = ids.filter((id) => state.items.some((n) => n.id === id && !n.readAt));
  if (!unread.length) return;
  const now = new Date();
  set({ items: state.items.map((n) => (unread.includes(n.id) ? { ...n, readAt: now } : n)) });
  await supabase.from('notifications').update({ read_at: now.toISOString() }).in('id', unread);
}

/** Marks every unread notification for an event read (after tagging from it, say). */
export async function markEventNotificationsRead(eventId: string): Promise<void> {
  if (!state.userId) return;
  const now = new Date();
  set({ items: state.items.map((n) => (n.eventId === eventId && !n.readAt ? { ...n, readAt: now } : n)) });
  // In the database too, even if the list hasn't loaded yet (opened straight from a push).
  await supabase
    .from('notifications')
    .update({ read_at: now.toISOString() })
    .eq('event_id', eventId)
    .is('read_at', null);
}

/**
 * Unread rows as bell items. A tag reminder disappears once you've tagged someone from that event;
 * the host's "How was it?" stays until opened.
 */
export function bellItemsFromInbox(items: DbNotification[], taggedEventIds: string[]) {
  const tagged = new Set(taggedEventIds);
  return items
    .filter((n) => !n.readAt)
    .filter((n) => !(n.kind === 'tag_reminder' && n.eventId && tagged.has(n.eventId)))
    .map((n) => ({
      id: `db-${n.id}`,
      dbId: n.id,
      type: n.kind === 'host_message' ? ('message' as const) : ('reflect' as const),
      title: n.title,
      body: n.body,
      when: n.createdAt,
      read: false,
      eventId: n.eventId ?? undefined,
      url: n.url,
    }));
}
