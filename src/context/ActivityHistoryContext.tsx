import { createContext, useContext, useEffect, useMemo, useState, ReactNode, useCallback } from 'react';
import { PastAttendance, TaggedConnection } from '@/types/event';
import { useAdmin } from '@/hooks/useAdmin';
import { getUserProfile } from '@/lib/userProfile';
import { isDbId, sendTagsDb, useConnectionsDb } from '@/lib/connectionsDb';
import { useEvents } from '@/context/EventsContext';
import { DEMO_CONNECTION_TAGS, DEMO_PAST_ATTENDANCE, isTestMode, lastTestMode, rememberTestMode, setSamplePeopleOn } from '@/lib/testMode';

const TEST_TAGS_KEY = 'sync.testTags.v1';

/** Test mode keeps your tags across reloads, so a demo survives a refresh. */
const loadTestTags = (): TaggedConnection[] => {
  try {
    const raw = window.localStorage.getItem(TEST_TAGS_KEY);
    const list = raw ? (JSON.parse(raw) as TaggedConnection[]) : [];
    return list.map(t => ({ ...t, taggedAt: new Date(t.taggedAt) }));
  } catch {
    return [];
  }
};

interface ActivityHistoryValue {
  history: PastAttendance[];
  addAttendance: (a: PastAttendance) => void;
  /** How many times the user has shown up to a given series. */
  seriesCount: (seriesId?: string) => number;
  /** How many times the user has crossed paths with another user. */
  crossedPathsWith: (participantId: string) => number;
  /** All participant ids the user has crossed paths with, ordered by frequency. */
  topCoAttendees: () => { id: string; count: number }[];
  /** Categories ranked by how often the user attends them. */
  categoryAffinity: () => Record<string, number>;
  /** Tagged-after-event connections (mutual = full connection unlocked). */
  tags: TaggedConnection[];
  tagAttendee: (t: TaggedConnection) => void;
  /** Simulate that some attendees have already tagged the user back. */
  hasTaggedMe: (participantId: string) => boolean;
  /** Two-way tagged connection — strongest signal, unlocks DMs. */
  isConnected: (participantId: string) => boolean;
  /** Everyone you are connected with: you tagged each other after the same event. */
  connectionIds: Set<string>;
  /** Admin test mode is on (sample people and demo shortcuts). */
  testOn: boolean;
}

const ActivityHistoryContext = createContext<ActivityHistoryValue | null>(null);

export const useActivityHistory = () => {
  const ctx = useContext(ActivityHistoryContext);
  if (!ctx) throw new Error('useActivityHistory must be used within ActivityHistoryProvider');
  return ctx;
};


export const ActivityHistoryProvider = ({ children }: { children: ReactNode }) => {
  const [ownHistory, setHistory] = useState<PastAttendance[]>([]);
  const [ownTags, setOwnTags] = useState<TaggedConnection[]>([]);

  // Test mode (admins on their own profile, src/lib/testMode.ts): demo connections, and every tag is returned.
  const { loading: adminLoading, isAdmin, email: sessionEmail } = useAdmin();
  const [profileVersion, setProfileVersion] = useState(0);
  useEffect(() => {
    const bump = () => setProfileVersion(v => v + 1);
    window.addEventListener('sync:profile-changed', bump);
    return () => window.removeEventListener('sync:profile-changed', bump);
  }, []);
  const testOn = useMemo(
    () => {
      const profileEmail = getUserProfile()?.email ?? null;
      // While the admin check loads, use the last answer for this profile; then the real one.
      if (adminLoading) return lastTestMode(profileEmail);
      const on = isTestMode({ isAdmin, sessionEmail, profileEmail });
      rememberTestMode(profileEmail, on);
      return on;
    },
    // profileVersion: re-check when the profile on this device changes (e.g. right after signing in).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [adminLoading, isAdmin, sessionEmail, profileVersion],
  );

  // Sample people appear on events only in test mode.
  useEffect(() => setSamplePeopleOn(testOn), [testOn]);

  // Test mode: the past events where you met your demo connections, for "Familiar faces" on cards.
  const history = useMemo<PastAttendance[]>(() => {
    if (!testOn) return ownHistory;
    const demo = DEMO_PAST_ATTENDANCE.filter(d => !ownHistory.some(h => h.eventId === d.eventId)).map(d => ({
      eventId: d.eventId,
      title: d.title,
      category: d.category,
      location: d.location,
      coAttendeeIds: d.coAttendeeIds,
      attendeeCount: d.coAttendeeIds.length + 1,
      date: new Date(Date.now() - d.daysAgo * 24 * 60 * 60 * 1000),
    }));
    return [...ownHistory, ...demo];
  }, [testOn, ownHistory]);

  // Signed-in members: tags you sent and your connections come from the database.
  const db = useConnectionsDb();
  const { allEvents: events } = useEvents();
  const dbTags = useMemo<TaggedConnection[]>(() => {
    if (!db.userId) return [];
    return db.signals.map(s => {
      const ev = db.events.get(s.eventId) ?? events.find(e => e.id === s.eventId);
      const conn = db.connections.get(s.taggedId);
      // For a connection, the week to make plans starts when they tagged you back.
      const at = conn && conn.createdAt > s.createdAt ? conn.createdAt : s.createdAt;
      return {
        participantId: s.taggedId,
        eventId: s.eventId,
        eventTitle: ev?.title ?? 'an event',
        eventCategory: ev?.category,
        taggedAt: at,
      };
    });
  }, [db.userId, db.signals, db.connections, db.events, events]);

  const tags = useMemo<TaggedConnection[]>(() => {
    if (!testOn) return [...dbTags, ...ownTags];
    const demo = DEMO_CONNECTION_TAGS
      .filter(d => !ownTags.some(t => t.participantId === d.participantId))
      .map(d => ({
        participantId: d.participantId,
        eventId: d.eventId,
        eventTitle: d.eventTitle,
        eventCategory: d.eventCategory,
        taggedAt: new Date(Date.now() - d.daysAgo * 24 * 60 * 60 * 1000),
      }));
    return [...demo, ...dbTags, ...ownTags];
  }, [testOn, ownTags, dbTags]);

  const addAttendance = useCallback((a: PastAttendance) => {
    setHistory(prev => [a, ...prev]);
  }, []);

  const seriesCount = useCallback((seriesId?: string) => {
    if (!seriesId) return 0;
    return history.filter(h => h.seriesId === seriesId).length;
  }, [history]);

  const crossedPathsWith = useCallback((participantId: string) => {
    return history.reduce((acc, h) => acc + (h.coAttendeeIds.includes(participantId) ? 1 : 0), 0);
  }, [history]);

  const topCoAttendees = useCallback(() => {
    const counts: Record<string, number> = {};
    history.forEach(h => h.coAttendeeIds.forEach(id => { counts[id] = (counts[id] || 0) + 1; }));
    return Object.entries(counts)
      .map(([id, count]) => ({ id, count }))
      .sort((a, b) => b.count - a.count);
  }, [history]);

  const categoryAffinity = useCallback(() => {
    const counts: Record<string, number> = {};
    history.forEach(h => { counts[h.category] = (counts[h.category] || 0) + 1; });
    return counts;
  }, [history]);

  const tagAttendee = useCallback((t: TaggedConnection) => {
    // Real members at a live event: a private signal in the database.
    if (db.userId && isDbId(t.participantId) && isDbId(t.eventId)) {
      void sendTagsDb(t.eventId, [t.participantId]);
      return;
    }
    setOwnTags(prev => prev.some(x => x.participantId === t.participantId && x.eventId === t.eventId)
      ? prev
      : [...prev, t]);
  }, [db.userId]);

  // In test mode everyone tags you back, so any tag unlocks a conversation.
  // Real members: only a connection (a mutual tag) shows; a one-way tag towards you stays private.
  const hasTaggedMe = useCallback((id: string) => testOn || db.connections.has(id), [testOn, db.connections]);

  const isConnected = useCallback((id: string) => {
    // The connection itself is what counts: your tag goes if its event is ever deleted.
    return db.connections.has(id) || (tags.some(t => t.participantId === id) && hasTaggedMe(id));
  }, [tags, hasTaggedMe, db.connections]);

  const connectionIds = useMemo(
    () => new Set([
      ...tags.filter(t => hasTaggedMe(t.participantId)).map(t => t.participantId),
      ...db.connections.keys(),
    ]),
    [tags, hasTaggedMe, db.connections],
  );

  const value = useMemo<ActivityHistoryValue>(() => ({
    history,
    addAttendance,
    seriesCount,
    crossedPathsWith,
    topCoAttendees,
    categoryAffinity,
    tags,
    tagAttendee,
    hasTaggedMe,
    isConnected,
    connectionIds,
    testOn,
  }), [history, addAttendance, seriesCount, crossedPathsWith, topCoAttendees, categoryAffinity, tags, tagAttendee, hasTaggedMe, isConnected, connectionIds, testOn]);

  return (
    <ActivityHistoryContext.Provider value={value}>{children}</ActivityHistoryContext.Provider>
  );
};


