import type { User } from '@supabase/supabase-js';
import type { UserProfile } from '@/lib/userProfile';

/**
 * Shared bits of the onboarding flow (/onboarding): interests, account, about you, how SYNC works.
 */
export const MIN_INTERESTS = 3;
export const MAX_INTERESTS = 5;

/**
 * Signed in with Google without going through onboarding (e.g. from the log-in page): no interests
 * picked and no privacy consent saved with the account. Members who already have interests are left alone.
 */
export const needsOnboarding = (
  user: Pick<User, 'user_metadata'> | null | undefined,
  profile: Pick<UserProfile, 'interests'> | null | undefined,
): boolean => !!user && !!profile && !user.user_metadata?.privacy_accepted_at && !profile.interests?.length;

// ── Interests picked before the account exists ─────────────────────────────
// Kept for an hour so they survive the trip to Google and back. Nothing personal is stored.

const DRAFT_KEY = 'sync.onboardingInterests.v1';
const DRAFT_MAX_AGE_MS = 60 * 60 * 1000;

export const saveDraftInterests = (interests: string[], now = Date.now()) => {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ interests, at: now }));
  } catch {
    /* storage unavailable: they pick again after signing in */
  }
};

export const getDraftInterests = (now = Date.now()): string[] => {
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as { interests?: string[]; at?: number } | null;
    if (!Array.isArray(draft?.interests) || typeof draft.at !== 'number' || now - draft.at > DRAFT_MAX_AGE_MS) return [];
    return draft.interests.slice(0, MAX_INTERESTS);
  } catch {
    return [];
  }
};

export const clearDraftInterests = () => {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* storage unavailable */
  }
};

// ── Details missing: remind them on Home ───────────────────────────────────
// Every member with something missing sees the reminder, so only closing it is stored (on this device).

/** Opens only the "About you" step. Used by the reminder on Home and by emails. */
export const ABOUT_YOU_PATH = '/onboarding?step=about';

const ABOUT_CLOSED_KEY = 'sync.aboutYouClosed.v1';

export const setAboutYouReminder = (on: boolean) => {
  try {
    if (on) localStorage.removeItem(ABOUT_CLOSED_KEY);
    else localStorage.setItem(ABOUT_CLOSED_KEY, '1');
  } catch {
    /* storage unavailable: no reminder */
  }
};

export const hasAboutYouReminder = (): boolean => {
  try {
    return localStorage.getItem(ABOUT_CLOSED_KEY) !== '1';
  } catch {
    return false;
  }
};

/** The details still missing, in words: "photo, nationality and neighbourhood". Empty when complete. */
export const missingAboutYou = (
  p: Pick<UserProfile, 'photo' | 'nationality' | 'neighborhood' | 'dateOfBirth' | 'interests'>,
): string => {
  const parts = [
    !p.photo && 'photo',
    !p.nationality?.trim() && 'nationality',
    !p.neighborhood?.trim() && 'neighbourhood',
    !p.dateOfBirth && 'date of birth',
    !p.interests?.length && 'interests',
  ].filter((x): x is string => !!x);
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
};
