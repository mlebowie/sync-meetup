import { createContext, useContext, useEffect, useRef, useState, ReactNode, useCallback } from 'react';
import { Event } from '@/types/event';
import { getUserProfile } from '@/lib/userProfile';
import { scheduleTestRecap } from '@/lib/testMode';
import { useAdmin } from '@/hooks/useAdmin';
import { toast } from '@/hooks/use-toast';
import { registerAttendanceDb, unregisterAttendanceDb, useConnectionsDb } from '@/lib/connectionsDb';

const KEY = 'sync.attending.v1';
const PREFS_KEY = 'sync.attending.prefs.v1';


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
  const { isAdmin, email: sessionEmail } = useAdmin();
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

  // Signed-in members: registrations for live events are also saved in the database (so other
  // attendees can tag you afterwards), and registrations made on another device show up here.
  const db = useConnectionsDb();
  const savedToDb = useRef<Set<string>>(attending);
  useEffect(() => {
    if (!db.userId || !db.ready) return;
    const missing = [...db.attendance.keys()].filter(id => !attending.has(id));
    if (missing.length) setAttendingState(prev => new Set([...prev, ...missing]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db.userId, db.ready]);
  useEffect(() => {
    const prev = savedToDb.current;
    savedToDb.current = attending;
    if (!db.userId || !db.ready) return;
    attending.forEach(id => { if (!db.attendance.has(id)) void registerAttendanceDb(id); });
    prev.forEach(id => { if (!attending.has(id)) void unregisterAttendanceDb(id); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attending, db.userId, db.ready]);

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
