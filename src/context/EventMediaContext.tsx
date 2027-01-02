import { createContext, useContext, useEffect, useMemo, useRef, useState, ReactNode, useCallback } from 'react';
import { getConnectionsDb, isDbId, useConnectionsDb } from '@/lib/connectionsDb';
import { likeEventPhoto, loadEventPhotos, PHOTO_LINKS_FRESH_MS, removeEventPhoto, shareEventPhoto } from '@/lib/eventPhotos';

export interface EventPhoto {
  id: string;
  eventId: string;
  /** data URL or remote image url */
  url: string;
  caption?: string;
  ownerId: string;
  ownerName: string;
  ownerAvatar?: string;
  likes: number;
  likedByMe: boolean;
  createdAt: string;
  /** Saved to the account, so others who went can see it. Otherwise it is on this device only. */
  shared?: boolean;
  /** Its file, for a shared photo. */
  path?: string;
}

interface EventMediaValue {
  photos: EventPhoto[];
  photosFor: (eventId: string) => EventPhoto[];
  /** Shares a photo with the people who went (signed-in members, real events). Returns a problem to show, or null. */
  addPhoto: (p: Omit<EventPhoto, 'id' | 'likes' | 'likedByMe' | 'createdAt' | 'shared' | 'path'>) => Promise<string | null>;
  /** Takes down your own photo. False when it didn't work. */
  removePhoto: (photo: EventPhoto) => Promise<boolean>;
  toggleLike: (photoId: string) => void;
  hasPhotos: (eventId: string) => boolean;
}

const KEY = 'sync.eventPhotos.v1';

const EventMediaContext = createContext<EventMediaValue | null>(null);

export const useEventMedia = () => {
  const ctx = useContext(EventMediaContext);
  if (!ctx) throw new Error('useEventMedia must be used within EventMediaProvider');
  return ctx;
};

const loadInitial = (): EventPhoto[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    // Only photos members added themselves; no sample attendee photos.
    return raw && raw !== '[]' ? (JSON.parse(raw) as EventPhoto[]) : [];
  } catch {
    return [];
  }
};

/** Highest engagement first, newest breaks ties. */
const rank = (a: EventPhoto, b: EventPhoto) =>
  b.likes - a.likes || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();

export const EventMediaProvider = ({ children }: { children: ReactNode }) => {
  // Photos kept on this device: added while signed out, or before photos were shared.
  const [local, setLocal] = useState<EventPhoto[]>(loadInitial);
  // Photos shared with the people who went, from the account.
  const [shared, setShared] = useState<EventPhoto[]>([]);
  const db = useConnectionsDb();
  const userId = db.userId;
  const wentTo = [...db.attendance.entries()].filter(([, a]) => a.confirmed).map(([id]) => id).sort().join(',');
  const loadedAt = useRef(0);

  const refresh = useCallback(async () => {
    if (!userId || !wentTo) {
      setShared([]);
      return;
    }
    const next = await loadEventPhotos(wentTo.split(','), userId);
    if (!next || getConnectionsDb().userId !== userId) return; // offline, or signed out meanwhile
    loadedAt.current = Date.now();
    setShared(next);
  }, [userId, wentTo]);

  useEffect(() => {
    void refresh();
    // Back in the app: see what others added, and renew links before they run out.
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - loadedAt.current > 60_000) void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(() => void refresh(), PHOTO_LINKS_FRESH_MS);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [refresh]);

  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(local));
    } catch {
      /* storage full (large data URLs) — keep in memory only */
    }
  }, [local]);

  const photos = useMemo(() => [...shared, ...local], [shared, local]);

  const photosFor = useCallback(
    (eventId: string) => photos.filter(p => p.eventId === eventId).sort(rank),
    [photos]
  );

  const hasPhotos = useCallback(
    (eventId: string) => photos.some(p => p.eventId === eventId),
    [photos]
  );

  const addPhoto: EventMediaValue['addPhoto'] = useCallback(async p => {
    if (userId && isDbId(p.eventId)) {
      let problem: string | null;
      try {
        problem = await shareEventPhoto(p.eventId, userId, p.url, p.caption);
      } catch {
        problem = 'Please try again in a moment.';
      }
      if (!problem) await refresh();
      return problem;
    }
    setLocal(prev => [
      {
        ...p,
        id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        likes: 0,
        likedByMe: false,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
    return null;
  }, [userId, refresh]);

  const removePhoto: EventMediaValue['removePhoto'] = useCallback(async photo => {
    if (photo.shared && !(await removeEventPhoto(photo))) return false;
    const without = (list: EventPhoto[]) => list.filter(p => p.id !== photo.id);
    if (photo.shared) setShared(without);
    else setLocal(without);
    return true;
  }, []);

  const toggleLike = useCallback((photoId: string) => {
    const flip = (list: EventPhoto[]) =>
      list.map(p =>
        p.id === photoId
          ? { ...p, likedByMe: !p.likedByMe, likes: Math.max(0, p.likes + (p.likedByMe ? -1 : 1)) }
          : p
      );
    const photo = shared.find(p => p.id === photoId);
    if (!photo || !userId) {
      setLocal(flip);
      return;
    }
    setShared(flip); // shows at once; undone if it doesn't save
    void likeEventPhoto(photoId, userId, !photo.likedByMe).then(saved => {
      if (!saved) setShared(flip);
    });
  }, [shared, userId]);

  const value = useMemo<EventMediaValue>(
    () => ({ photos, photosFor, addPhoto, removePhoto, toggleLike, hasPhotos }),
    [photos, photosFor, addPhoto, removePhoto, toggleLike, hasPhotos]
  );

  return <EventMediaContext.Provider value={value}>{children}</EventMediaContext.Provider>;
};
