import { ONBOARDING_INTERESTS } from '@/lib/userProfile';

/**
 * Browsing feeds curation: when someone keeps looking at an interest they didn't pick
 * (opening its events, filtering the feed by it), offer to add it to their interests.
 *
 * Kept on this device only. A "look" is one event opened, or one day of filtering by it.
 */

const KEY = 'sync.interestViews.v1';
const SESSION_KEY = 'sync.interestNudge.offeredThisSession';
export const INTEREST_VIEW_EVENT = 'sync:interest-view';

/** Looks needed before the offer appears. */
export const VIEWS_TO_OFFER = 3;
/** An offer that is ignored comes back once more, in a later visit, then stops. */
const MAX_OFFERS = 2;

interface Entry {
  views: string[];
  offers: number;
  declined?: boolean;
}
type Store = Record<string, Entry>;

const read = (): Store => {
  try {
    return JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Store;
  } catch {
    return {};
  }
};
const write = (s: Store) => {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Storage full or blocked: the offer just won't appear.
  }
};
const entry = (s: Store, id: string): Entry => (s[id] ??= { views: [], offers: 0 });

const today = () => new Date().toISOString().slice(0, 10);

/** The interest an event belongs to, by its category label (one label per event). */
export const interestForCategory = (category: string): string | null =>
  ONBOARDING_INTERESTS.find(i => i.label.toLowerCase() === category.trim().toLowerCase())?.id ?? null;

const record = (id: string, key: string, profileInterests: string[]) => {
  if (profileInterests.includes(id)) return;
  const s = read();
  const e = entry(s, id);
  if (e.views.includes(key)) return;
  e.views = [...e.views, key].slice(-20);
  write(s);
  window.dispatchEvent(new CustomEvent(INTEREST_VIEW_EVENT));
};

/** An event's details were looked at. */
export const recordEventView = (event: { id: string; category: string }, profileInterests: string[]) => {
  const id = interestForCategory(event.category);
  if (id) record(id, `e:${event.id}`, profileInterests);
};

/** The feed was filtered by these interests (counts once a day each). */
export const recordFilterView = (interestIds: string[], profileInterests: string[]) => {
  interestIds.forEach(id => record(id, `f:${today()}`, profileInterests));
};

/** The interest to offer now, if any: looked at enough, not theirs, not declined, once per visit. */
export const interestToOffer = (profileInterests: string[]): string | null => {
  try {
    if (window.sessionStorage.getItem(SESSION_KEY)) return null;
  } catch {
    // ignore
  }
  const s = read();
  const due = Object.entries(s)
    .filter(([id, e]) => !profileInterests.includes(id) && !e.declined && e.offers < MAX_OFFERS && e.views.length >= VIEWS_TO_OFFER)
    .sort((a, b) => b[1].views.length - a[1].views.length);
  return due[0]?.[0] ?? null;
};

export const markOffered = (id: string) => {
  const s = read();
  entry(s, id).offers += 1;
  write(s);
  try {
    window.sessionStorage.setItem(SESSION_KEY, id);
  } catch {
    // ignore
  }
};

/** "Not now": don't ask about this interest again. */
export const declineInterest = (id: string) => {
  const s = read();
  entry(s, id).declined = true;
  write(s);
};
