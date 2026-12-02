import { createContext, useContext, useEffect, useRef, useState, ReactNode, useCallback } from 'react';
import { Event } from '@/types/event';
import { getUserProfile } from '@/lib/userProfile';
import { scheduleTestRecap } from '@/lib/testMode';
import { useAdmin } from '@/hooks/useAdmin';
import { toast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';

const KEY = 'sync.attending.v1';
const PREFS_KEY = 'sync.attending.prefs.v1';
// Set once per account per browser, after that browser's existing "Attend" list was uploaded.
const syncedKey = (userId: string) => `sync.attending.synced.v1.${userId}`;
// Only real events (database ids) are saved to the account; sample events stay on the device.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;


export type ReminderMethod = 'none' | 'sms' | 'email';

export interface AttendingPrefs {
  reminder: ReminderMethod;
  push: boolean;
  contact?: string;
}

interface AttendingContextValue {
  attending: Set<string>;
  prefs: Record<string, AttendingPrefs>;
  toggle: (eventId: string) => boolean; // returns next attending state
  setAttending: (eventId: string, value: boolean) => void;
  isAttending: (eventId: string) => boolean;
  getAttendingEvents: (allEvents: Event[]) => Event[];
  updatePrefs: (eventId: string, patch: Partial<AttendingPrefs>) => void;
  getPrefs: (eventId: string) => AttendingPrefs;
}

const DEFAULT_PREFS: AttendingPrefs = { reminder: 'none', push: true };

const AttendingContext = createContext<AttendingContextValue | null>(null);

export const useAttending = () => {
  const ctx = useContext(AttendingContext);
  if (!ctx) throw new Error('useAttending must be used within AttendingProvider');
  return ctx;
};

const loadSet = (): Set<string> => {
  if (typeof window === 'undefined') return new Set();
  try {
    // Only events the member registered for themselves; no sample calendar.
    const raw = window.localStorage.getItem(KEY);
    return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
  } catch { return new Set(); }
};

const loadPrefs = (): Record<string, AttendingPrefs> => {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
};

export const AttendingProvider = ({ children }: { children: ReactNode }) => {
  const [attending, setAttendingState] = useState<Set<string>>(loadSet);
  const [prefs, setPrefs] = useState<Record<string, AttendingPrefs>>(loadPrefs);

  useEffect(() => {
    window.localStorage.setItem(KEY, JSON.stringify(Array.from(attending)));
  }, [attending]);

  // Test mode only (admins on their own profile): 10 seconds after registering, a "How was it?"
  // notification arrives (src/lib/testMode.ts).
  const { isAdmin, email: sessionEmail, userId } = useAdmin();
  const seenAttending = useRef<Set<string>>(attending);
  useEffect(() => {
    const added = [...attending].filter(id => !seenAttending.current.has(id));
    seenAttending.current = attending;
    const access = { isAdmin, sessionEmail, profileEmail: getUserProfile()?.email ?? null };
    added.forEach(id =>
      scheduleTestRecap(id, access, () =>
        toast({ title: 'How was your event?', description: 'Open notifications to rate it. (Test mode)' }),
      ),
    );
  }, [attending, isAdmin, sessionEmail]);

  // --- Saving registrations to the account (public.event_registrations) ---
  // The browser list above stays as a fast local copy (and is all guests have). When signed in,
  // the account's registrations are loaded and every Attend / cancel is written back.
  const attendingRef = useRef(attending);
  attendingRef.current = attending;
  // Event ids the account is known to hold; null until loaded (or when signed out).
  const savedRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    savedRef.current = null;
    if (!userId) return;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from('event_registrations')
        .select('event_id')
        .eq('user_id', userId);
      if (cancelled) return;
      if (error) { console.warn('[attending] could not load registrations', error.message); return; }
      const saved = new Set((data ?? []).map(r => r.event_id));
      let firstSync = false;
      try { firstSync = !window.localStorage.getItem(syncedKey(userId)); } catch { /* storage off */ }
      const merged = new Set(saved);
      attendingRef.current.forEach(id => {
        // First time on this browser: keep what was clicked here so it gets uploaded.
        // Sample (non-database) events always stay local.
        if (firstSync || !UUID_RE.test(id)) merged.add(id);
      });
      savedRef.current = saved;
      seenAttending.current = merged; // loading the account isn't "registering": no test recaps
      setAttendingState(merged);
      try { window.localStorage.setItem(syncedKey(userId), '1'); } catch { /* storage off */ }
    })();
    return () => { cancelled = true; };
  }, [userId]);

  useEffect(() => {
    const saved = savedRef.current;
    if (!userId || !saved) return;
    const current = [...attending].filter(id => UUID_RE.test(id));
    const adds = current.filter(id => !saved.has(id));
    const removes = [...saved].filter(id => !attending.has(id));
    if (!adds.length && !removes.length) return;
    savedRef.current = new Set(current);
    // One insert per event, so an event that no longer exists can't block the others.
    adds.forEach(eventId => {
      supabase
        .from('event_registrations')
        .upsert({ user_id: userId, event_id: eventId }, { onConflict: 'user_id,event_id', ignoreDuplicates: true })
        .then(({ error }) => { if (error) console.warn('[attending] could not save registration', eventId, error.message); });
    });
    if (removes.length) {
      supabase
        .from('event_registrations')
        .delete()
        .eq('user_id', userId)
        .in('event_id', removes)
        .then(({ error }) => { if (error) console.warn('[attending] could not cancel registration', error.message); });
    }
  }, [attending, userId]);

  useEffect(() => {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  }, [prefs]);

  // Re-seed when a profile is created mid-session (login while providers mounted).
  useEffect(() => {
    const onProfileChanged = () => setAttendingState(loadSet());
    window.addEventListener('sync:profile-changed', onProfileChanged);
    return () => window.removeEventListener('sync:profile-changed', onProfileChanged);
  }, []);

  const toggle = useCallback((eventId: string) => {
    let nextState = false;
    setAttendingState(prev => {
      const next = new Set(prev);
      if (next.has(eventId)) { next.delete(eventId); nextState = false; }
      else { next.add(eventId); nextState = true; }
      return next;
    });
    setPrefs(prev => prev[eventId] ? prev : { ...prev, [eventId]: { ...DEFAULT_PREFS } });
    return nextState;
  }, []);

  const setAttending = useCallback((eventId: string, value: boolean) => {
    setAttendingState(prev => {
      const next = new Set(prev);
      if (value) next.add(eventId); else next.delete(eventId);
      return next;
    });
    if (value) setPrefs(prev => prev[eventId] ? prev : { ...prev, [eventId]: { ...DEFAULT_PREFS } });
  }, []);

  const isAttending = useCallback((id: string) => attending.has(id), [attending]);

  const getAttendingEvents = useCallback(
    (events: Event[]) => events.filter(e => attending.has(e.id)),
    [attending]
  );

  const updatePrefs = useCallback((eventId: string, patch: Partial<AttendingPrefs>) => {
    setPrefs(prev => ({ ...prev, [eventId]: { ...DEFAULT_PREFS, ...prev[eventId], ...patch } }));
  }, []);

  const getPrefs = useCallback((eventId: string) => prefs[eventId] ?? DEFAULT_PREFS, [prefs]);

  return (
    <AttendingContext.Provider value={{ attending, prefs, toggle, setAttending, isAttending, getAttendingEvents, updatePrefs, getPrefs }}>
      {children}
    </AttendingContext.Provider>
  );
};
