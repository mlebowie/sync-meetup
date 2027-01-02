import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';

import { isDbId } from '@/lib/connectionsDb';
import { sendEventInvites, useEventInvitesDb, withdrawEventInvites } from '@/lib/eventInvitesDb';

/**
 * Who the user has invited to which event. Invites to real members are stored in the database and
 * reach them (src/lib/eventInvitesDb.ts). Sample people (admin test mode) stay in the browser.
 */
const KEY = 'sync.invites.v1';

type InviteMap = Record<string, string[]>;

interface InvitesContextValue {
  getInvited: (eventId: string) => string[];
  /** The people you invited who are now going. */
  getAccepted: (eventId: string) => string[];
  /** Sends the invites. `reached` lists who they went to. */
  invite: (eventId: string, participantIds: string[]) => Promise<{ reached: string[]; error: string | null }>;
  /** Takes invites back. False when that didn't save. */
  uninvite: (eventId: string, participantIds: string[]) => Promise<boolean>;
}

const InvitesContext = createContext<InvitesContextValue | null>(null);

export const useInvites = () => {
  const ctx = useContext(InvitesContext);
  if (!ctx) throw new Error('useInvites must be used within InvitesProvider');
  return ctx;
};

const load = (): InviteMap => {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
};

export const InvitesProvider = ({ children }: { children: ReactNode }) => {
  const [invites, setInvites] = useState<InviteMap>(load);

  useEffect(() => {
    try { window.localStorage.setItem(KEY, JSON.stringify(invites)); } catch { /* storage full or blocked */ }
  }, [invites]);

  const { sent } = useEventInvitesDb();

  const getInvited = useCallback(
    (eventId: string) => [...(invites[eventId] ?? []), ...(sent[eventId] ?? []).map(i => i.userId)],
    [invites, sent],
  );
  const getAccepted = useCallback(
    (eventId: string) => (sent[eventId] ?? []).filter(i => i.accepted).map(i => i.userId),
    [sent],
  );

  const invite = useCallback(async (eventId: string, ids: string[]) => {
    const real = isDbId(eventId) ? ids.filter(isDbId) : [];
    const samples = ids.filter(id => !isDbId(id));
    if (samples.length) {
      setInvites(prev => ({ ...prev, [eventId]: [...new Set([...(prev[eventId] ?? []), ...samples])] }));
    }
    if (!real.length) return { reached: samples, error: null };
    const { reached, error } = await sendEventInvites(eventId, real);
    return { reached: [...samples, ...reached], error };
  }, []);

  const uninvite = useCallback(async (eventId: string, ids: string[]) => {
    const drop = new Set(ids);
    setInvites(prev => {
      const left = (prev[eventId] ?? []).filter(id => !drop.has(id));
      const next = { ...prev };
      if (left.length) next[eventId] = left; else delete next[eventId];
      return next;
    });
    const real = ids.filter(isDbId);
    return real.length ? withdrawEventInvites(eventId, real) : true;
  }, []);

  return (
    <InvitesContext.Provider value={{ getInvited, getAccepted, invite, uninvite }}>
      {children}
    </InvitesContext.Provider>
  );
};
