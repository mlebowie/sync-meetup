import { ONBOARDING_INTERESTS } from '@/lib/userProfile';

/**
 * The one category vocabulary for SYNC. It is exactly the list of interests a
 * user picks during onboarding, so an event's category always matches a filter.
 */
export const EVENT_CATEGORIES: string[] = ONBOARDING_INTERESTS.map((i) => i.label);

/** Older or source-specific labels, mapped onto the onboarding vocabulary. */
const LEGACY: Record<string, string> = {
  'health & fitness': 'Health & wellness',
  wellness: 'Health & wellness',
  fitness: 'Health & wellness',
  'sports & fitness': 'Sports',
  'outdoors activities': 'Outdoors activities',
  outdoors: 'Outdoors activities',
  social: 'Social networking',
  networking: 'Social networking',
  community: 'Social networking',
  professional: 'Professional development',
  'food & drinks': 'Dining & cooking',
  music: 'Music & live events',
  arts: 'Arts & culture',
  'arts & theatre': 'Arts & culture',
  tech: 'Tech & AI',
  dancing: 'Dance',
};

const WELLNESS = /yoga|pilates|breathwork|wellness|wellbeing|meditation|mindful|barre|gym|fitness/;

/**
 * A one-day event with "market" in its title (Christmas market, vintage market)
 * is a Pop-up event, never Arts & culture. The database enforces the same rule
 * on every save (is_one_day_market), so forms only show it early.
 */
export const isMarketTitle = (title: string | null | undefined) => /\bmarkets?\b/i.test(title ?? '');
export const MARKET_CATEGORY = 'Pop-up events';

/** Returns the onboarding category for any stored label (falls back to Social networking). */
export const normalizeCategory = (raw: string | null | undefined, title = ''): string => {
  const value = (raw ?? '').trim();
  const exact = EVENT_CATEGORIES.find((c) => c.toLowerCase() === value.toLowerCase());
  if (exact) return exact;
  const key = value.toLowerCase();
  // "Sports & fitness" covers both; yoga-type sessions belong under wellness.
  if (key === 'sports & fitness' && WELLNESS.test(title.toLowerCase())) return 'Health & wellness';
  return LEGACY[key] ?? 'Social networking';
};
