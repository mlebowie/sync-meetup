import { useSyncExternalStore } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { rememberPeople, toPerson } from '@/lib/connectionsDb';
import { fetchEventsByIds } from '@/lib/liveEvents';
import type { Event } from '@/types/event';

/**
 * Invites between connections, stored in Supabase (migration 20261229100000_event_chats_and_invites).
 * The database decides who can be invited; the inviter never learns that someone said "Not this time".
 */
export interface ReceivedInvite {
  eventId: string;
  /** Everyone who invited you to this event, newest first. */
  inviterIds: string[];
  at: Date;
}

export interface EventInvitesState {
  userId: string | null;
  received: ReceivedInvite[];
  /** Per event: the people you invited, and whether they're going. */
  sent: Record<string, { userId: string; accepted: boolean }[]>;
  /** Events you're invited to (they may not be in your feed). */
  events: Map<string, Event>;
}

const empty = (userId: string | null = null): EventInvitesState => ({ userId, received: [], sent: {}, events: new Map() });
let state = empty();
const listeners = new Set<() => void>();
const set = (patch: Partial<EventInvitesState>) => {
  state = { ...state, ...patch };
  listeners.forEach(l => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const getEventInvitesDb = () => state;
export const useEventInvitesDb = () => useSyncExternalStore(subscribe, getEventInvitesDb, getEventInvitesDb);

/** One entry per event, however many people sent an invite to it. */
export function groupReceived(rows: { event_id: string; inviter_id: string; created_at: string }[]): ReceivedInvite[] {
  const byEvent = new Map<string, ReceivedInvite>();
  rows.forEach(r => {
    const at = new Date(r.created_at);
    const seen = byEvent.get(r.event_id);
    if (!seen) byEvent.set(r.event_id, { eventId: r.event_id, inviterIds: [r.inviter_id], at });
    else {
      seen.inviterIds.push(r.inviter_id);
      if (at > seen.at) seen.at = at;
    }
  });
  return [...byEvent.values()];
}

export async function refreshEventInvites(): Promise<void> {
  const userId = state.userId;
  if (!userId) return;
  const [received, sent] = await Promise.all([supabase.rpc('my_event_invites'), supabase.rpc('my_sent_invites')]);
  if (state.userId !== userId) return; // signed out meanwhile
  if (sent.data) {
    const map: EventInvitesState['sent'] = {};
    sent.data.forEach(r => (map[r.event_id] ??= []).push({ userId: r.invitee_id, accepted: r.accepted }));
    set({ sent: map });
  }
  if (!received.data) return;
  rememberPeople(received.data.map(r => toPerson(r.inviter_id, r.first_name, r.photo)));
  const list = groupReceived(received.data);
  const fetched = await fetchEventsByIds(list.map(i => i.eventId).filter(id => !state.events.has(id)));
  if (state.userId !== userId) return;
  const events = new Map(state.events);
  fetched.forEach(e => events.set(e.id, e));
  set({ received: list, events });
}

/** Sends invites. `reached` holds the people it went to; null with a message when it failed. */
export async function sendEventInvites(eventId: string, userIds: string[]): Promise<{ reached: string[]; error: string | null }> {
  if (!state.userId) return { reached: [], error: 'Sign in to invite people.' };
  const { data, error } = await supabase.rpc('send_event_invites', { p_event_id: eventId, p_user_ids: userIds });
  if (error) return { reached: [], error: 'Please try again in a moment.' };
  void refreshEventInvites();
  return { reached: data ?? [], error: null };
}

export async function withdrawEventInvites(eventId: string, userIds: string[]): Promise<boolean> {
  const { error } = await supabase.rpc('withdraw_event_invites', { p_event_id: eventId, p_user_ids: userIds });
  await refreshEventInvites();
  return !error;
}

/** "Not this time": the invite goes away; the person who sent it isn't told. */
export async function declineEventInvites(eventId: string): Promise<boolean> {
  const before = state.received;
  set({ received: before.filter(i => i.eventId !== eventId) });
  const { error } = await supabase.rpc('decline_event_invites', { p_event_id: eventId });
  if (error) set({ received: before });
  return !error;
}

let channel: RealtimeChannel | null = null;
const onFocus = () => {
  if (document.visibilityState === 'visible') void refreshEventInvites();
};

/** Start for a signed-in member, or stop with null. Called by ConnectionsDbSync. */
export function startEventInvites(userId: string | null): void {
  if (userId === state.userId) return;
  if (channel) supabase.removeChannel(channel);
  channel = null;
  document.removeEventListener('visibilitychange', onFocus);
  state = empty(userId);
  listeners.forEach(l => l());
  if (!userId) return;
  document.addEventListener('visibilitychange', onFocus);
  channel = supabase
    .channel(`event-invites-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'event_invites', filter: `invitee_id=eq.${userId}` }, () => void refreshEventInvites())
    .subscribe(status => {
      // Also after a lost connection, to fetch what arrived meanwhile.
      if (status === 'SUBSCRIBED') void refreshEventInvites();
    });
  void refreshEventInvites();
}
