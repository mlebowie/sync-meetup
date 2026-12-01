/**
 * Where someone came from: the ?ref= value of the first link they opened (e.g. ?ref=socialhub).
 * Kept in this browser as `sync_ref` for 30 days; the first value wins. Saved once to the new
 * profile's signup_ref column when the account's profile is created.
 */
export const SIGNUP_REF_KEY = 'sync_ref';
export const SIGNUP_REF_TTL_MS = 30 * 24 * 60 * 60 * 1000;

interface StoredRef {
  value: string;
  savedAt: number;
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Letters, digits, dot, dash and underscore, up to 100 characters; anything else is ignored. */
export const cleanRef = (raw: string | null | undefined): string | null => {
  const value = (raw ?? '').trim();
  return /^[A-Za-z0-9._-]{1,100}$/.test(value) ? value : null;
};

const read = (storage: Storage, now: number): StoredRef | null => {
  try {
    const raw = storage.getItem(SIGNUP_REF_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredRef>;
    const value = cleanRef(parsed.value);
    if (!value || typeof parsed.savedAt !== 'number' || now - parsed.savedAt > SIGNUP_REF_TTL_MS) {
      storage.removeItem(SIGNUP_REF_KEY);
      return null;
    }
    return { value, savedAt: parsed.savedAt };
  } catch {
    try {
      storage.removeItem(SIGNUP_REF_KEY);
    } catch {
      // Storage blocked.
    }
    return null;
  }
};

/** Saves ?ref= from this address unless an unexpired one is already kept. */
export const captureSignupRef = (search: string, storage: Storage = window.localStorage, now = Date.now()) => {
  try {
    const value = cleanRef(new URLSearchParams(search).get('ref'));
    if (!value || read(storage, now)) return;
    storage.setItem(SIGNUP_REF_KEY, JSON.stringify({ value, savedAt: now } satisfies StoredRef));
  } catch {
    // Storage blocked (private mode): nothing is kept.
  }
};

/** The kept ref, or null if there is none or it is older than 30 days. */
export const getSignupRef = (storage: Storage = window.localStorage, now = Date.now()): string | null => {
  try {
    return read(storage, now)?.value ?? null;
  } catch {
    return null;
  }
};
