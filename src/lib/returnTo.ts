/**
 * Where to send someone after they sign up or log in, when they started somewhere other than the
 * home feed (today: a live check-in page). Kept in this browser for an hour, so it also survives the
 * Google sign-in redirect and the email confirmation link. Only app paths under /checkin/ are kept.
 */
const KEY = 'sync.returnTo.v1';
const MAX_AGE_MS = 60 * 60 * 1000;

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;

const ALLOWED = /^\/checkin\/[a-z0-9-]{6,40}(\?[A-Za-z0-9=&._-]*)?$/;

export const isAllowedReturnTo = (path: string | null | undefined): path is string => !!path && ALLOWED.test(path);

export function setReturnTo(path: string, storage: Storage = window.localStorage, now = Date.now()) {
  if (!isAllowedReturnTo(path)) return;
  try {
    storage.setItem(KEY, JSON.stringify({ path, at: now }));
  } catch {
    /* storage unavailable */
  }
}

export function peekReturnTo(storage: Storage = window.localStorage, now = Date.now()): string | null {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { path?: string; at?: number };
    if (!isAllowedReturnTo(parsed.path) || typeof parsed.at !== 'number' || now - parsed.at > MAX_AGE_MS) {
      storage.removeItem(KEY);
      return null;
    }
    return parsed.path;
  } catch {
    return null;
  }
}

/** Returns the kept path once and forgets it. */
export function takeReturnTo(storage: Storage = window.localStorage, now = Date.now()): string | null {
  const path = peekReturnTo(storage, now);
  if (path) {
    try {
      storage.removeItem(KEY);
    } catch {
      /* storage unavailable */
    }
  }
  return path;
}
