import { Event, GroupSize, Vibe } from '@/types/event';
import { ONBOARDING_INTERESTS, matchesInterests } from '@/lib/userProfile';

/**
 * The one set of filters for the signed-in home feed. The pinned bar edits it
 * and every section reads it, so a choice made once applies to the whole page.
 */
export interface FeedFilters {
  /** Selected interest ids. Empty means the user's own interests (or every interest with anyInterest). */
  interests: string[];
  /** Reset in the interests list: nothing selected, so events of every interest show. */
  anyInterest?: boolean;
  time: 'any' | 'today' | 'week' | 'month' | 'next-month';
  size: GroupSize[];
  /** Chill, Social, Lively. Empty means any vibe. */
  vibes?: Vibe[];
  womenOnly: boolean;
  lgbtqFriendly: boolean;
  petFriendly: boolean;
}

export const DEFAULT_FEED_FILTERS: FeedFilters = {
  interests: [],
  anyInterest: false,
  time: 'any',
  size: [],
  vibes: [],
  womenOnly: false,
  lgbtqFriendly: false,
  petFriendly: false,
};

const DAY = 24 * 60 * 60 * 1000;

// Porto's wall-clock date for a moment, and the moment a Porto date and hour begin.
const portoParts = (t: number) => {
  const [y, m, d] = new Date(t).toLocaleDateString('en-CA', { timeZone: 'Europe/Lisbon' }).split('-').map(Number);
  return { y, m, d };
};
const portoMidnight = (y: number, m: number, d: number) => {
  // Lisbon is UTC+0 or UTC+1: start from UTC midnight and step back an hour if Porto was already past it.
  const utc = Date.UTC(y, m - 1, d);
  const hourThere = Number(new Date(utc).toLocaleString('en-GB', { timeZone: 'Europe/Lisbon', hour: '2-digit', hour12: false }));
  return utc - hourThere * 3600_000;
};

/** The start and end (exclusive) of a "When" choice, in Porto time. */
export const timeRange = (time: FeedFilters['time'], now = Date.now()): [number, number] => {
  const { y, m, d } = portoParts(now);
  switch (time) {
    case 'today': return [now, portoMidnight(y, m, d + 1)];
    case 'week': return [now, now + 7 * DAY];
    case 'month': return [now, portoMidnight(y, m + 1, 1)];
    case 'next-month': return [portoMidnight(y, m + 1, 1), portoMidnight(y, m + 2, 1)];
    default: return [-Infinity, Infinity];
  }
};

export const TIME_LABELS: Record<FeedFilters['time'], string> = {
  any: 'Any time',
  today: 'Today',
  week: 'This week',
  month: 'This month',
  'next-month': 'Next month',
};

/** How many chips are switched on; "Clear filters" appears from two. */
export const activeFilterCount = (f: FeedFilters) =>
  f.interests.length +
  (f.time !== 'any' ? 1 : 0) +
  f.size.length +
  (f.vibes?.length ?? 0) +
  (f.womenOnly ? 1 : 0) +
  (f.lgbtqFriendly ? 1 : 0) +
  (f.petFriendly ? 1 : 0);

/** The interests a section should match: the selected ones, or all of the user's own. */
export const interestScope = (f: FeedFilters, profileInterests: string[]) =>
  f.interests.length ? f.interests : f.anyInterest ? [] : profileInterests;

export const interestLabel = (id: string) => ONBOARDING_INTERESTS.find(i => i.id === id)?.label ?? id;

/** "Sports", "Sports and Games", or "your interests" when All is on. */
export const scopeName = (f: FeedFilters) =>
  f.interests.length ? f.interests.map(interestLabel).join(' and ') : f.anyInterest ? 'every interest' : 'your interests';

/**
 * When exactly one interest is selected, every card on the page shares that
 * category, so cards drop their category pill.
 */

export const applyFeedFilters = (
  events: Event[],
  f: FeedFilters,
  profileInterests: string[],
  opts: { ignoreTime?: boolean; allInterestsByDefault?: boolean } = {},
): Event[] => {
  // allInterestsByDefault: with no interest chip picked, keep events of every interest (community partners).
  const anyInterest = opts.allInterestsByDefault && f.interests.length === 0;
  const scope = interestScope(f, profileInterests);
  const now = Date.now();
  const [from, to] = opts.ignoreTime ? [-Infinity, Infinity] : timeRange(f.time, now);
  return events.filter(e => {
    if (!anyInterest && !matchesInterests(e, scope)) return false;
    const t = e.date.getTime();
    if (t < from || t >= to) return false;
    if (f.size.length && !f.size.includes(e.groupSize)) return false;
    if (f.vibes?.length && !f.vibes.includes(e.vibe)) return false;
    if (f.womenOnly && !e.womenOnly) return false;
    if (f.lgbtqFriendly && !e.lgbtqFriendly) return false;
    if (f.petFriendly && !e.petFriendly) return false;
    return true;
  });
};

/**
 * The nearest interests to each one, closest first: what someone who likes the first
 * would most likely enjoy next. Used to fill a thin feed.
 */
export const RELATED_INTERESTS: Record<string, string[]> = {
  sports: ['outdoors', 'health-wellness', 'dance'],
  dance: ['music-live', 'health-wellness', 'sports'],
  'social-networking': ['dining-cooking', 'cultural-exchange', 'games'],
  'dining-cooking': ['social-networking', 'popup-events', 'cultural-exchange'],
  'popup-events': ['arts-theatre', 'dining-cooking', 'music-live'],
  outdoors: ['sports', 'health-wellness', 'social-networking'],
  'tech-ai': ['professional', 'education', 'social-networking'],
  'arts-theatre': ['music-live', 'cultural-exchange', 'popup-events'],
  games: ['social-networking', 'arts-theatre', 'dining-cooking'],
  'health-wellness': ['spirituality', 'sports', 'outdoors'],
  religion: ['spirituality', 'charity', 'cultural-exchange'],
  spirituality: ['health-wellness', 'religion', 'charity'],
  'music-live': ['dance', 'arts-theatre', 'popup-events'],
  professional: ['tech-ai', 'education', 'social-networking'],
  education: ['languages', 'professional', 'tech-ai'],
  languages: ['cultural-exchange', 'education', 'social-networking'],
  'cultural-exchange': ['languages', 'arts-theatre', 'social-networking'],
  charity: ['cultural-exchange', 'spirituality', 'social-networking'],
};

/** A feed with fewer events than this in the next 7 days counts as thin. */
export const THIN_FEED_THRESHOLD = 3;
const MAX_RELATED = 3;

export interface ThinFeed {
  /** How many events the current interests have in the next 7 days. */
  count: number;
  /** The nearest interests that do have events this week, closest first. */
  related: { id: string; count: number }[];
  /** This week's events from those interests, soonest first. */
  events: Event[];
}

/**
 * When the interests in use have only a few events in the next 7 days, the nearest
 * interests that do have events, and those events. Null when the feed is not thin, or
 * when nothing nearby has events either. The other chips (size, women only and so on)
 * still apply.
 */
export const thinFeedSuggestions = (events: Event[], f: FeedFilters, profileInterests: string[]): ThinFeed | null => {
  const scope = interestScope(f, profileInterests);
  if (scope.length === 0) return null;
  const week = (fl: FeedFilters, own: string[]) => applyFeedFilters(events, { ...fl, time: 'week' }, own);
  const count = week(f, profileInterests).length;
  if (count >= THIN_FEED_THRESHOLD) return null;

  // Nearest first: each interest's closest relation, then the next ones, skipping repeats.
  const candidates: string[] = [];
  for (let rank = 0; rank < 3; rank++) {
    for (const id of scope) {
      const r = RELATED_INTERESTS[id]?.[rank];
      if (r && !scope.includes(r) && !candidates.includes(r)) candidates.push(r);
    }
  }

  const related: { id: string; count: number }[] = [];
  const picked = new Map<string, Event>();
  for (const id of candidates) {
    if (related.length >= MAX_RELATED) break;
    const found = week({ ...f, interests: [id] }, profileInterests);
    if (found.length === 0) continue;
    related.push({ id, count: found.length });
    found.forEach(e => picked.set(e.id, e));
  }
  if (related.length === 0) return null;

  // Events already in the member's own feed aren't repeated here.
  const own = new Set(week(f, profileInterests).map(e => e.id));
  const suggested = [...picked.values()]
    .filter(e => !own.has(e.id))
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  return { count, related, events: suggested };
};

/** Every feed section lists its events soonest first. */
export const soonestFirst = <T extends { date: Date }>(events: T[]): T[] =>
  [...events].sort((a, b) => a.date.getTime() - b.date.getTime());
