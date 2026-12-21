import { Event } from '@/types/event';

/** A hand-picked set of events shown as its own section, for members with certain interests. */
export interface Spotlight {
  id: string;
  headline: string;
  subheading: string;
  /** Shown to members with any of these interests. */
  interestIds: string[];
  /** Event ids, in any order: cards are shown soonest first. Events can also be added from /curate. */
  eventIds: string[];
}

/** An event joins a section in /curate by getting the tag `section:<spotlight id>`. */
export const SECTION_TAG_PREFIX = 'section:';
export const sectionTag = (spotlight: Spotlight) => `${SECTION_TAG_PREFIX}${spotlight.id}`;
export const sectionsFromTags = (tags: string[]) =>
  tags.filter(t => t.startsWith(SECTION_TAG_PREFIX)).map(t => t.slice(SECTION_TAG_PREFIX.length));

/** São Silvestre build-up, 15 to 20 December 2026. Hides itself once these events are over. */
export const RACE_READY: Spotlight = {
  id: 'race-ready-2026',
  headline: 'Get Race Ready!',
  subheading:
    'Show up for events this week designed to get you and your friends race ready for the upcoming São Silvestre race.',
  interestIds: ['sports'],
  eventIds: [
    '026cf628-af4b-4e37-936a-b6848ccc33d0', // Recovery and Injury Talks by Movewell, Tue 15 Dec
    '0e14e584-8043-4b6c-bcc3-ccc680915335', // Track Sessions with Can Track Club (AM), Wed 16 Dec
    '9dbff515-f8f7-444a-83f4-981d75e0b76b', // Track Sessions with Can Track Club (PM), Wed 16 Dec
    '25dcf667-562c-4109-882a-ad1755d8bf95', // Guided breathwork and Race visualization by Paris, Thu 17 Dec
    '1db08f24-c7c9-4190-96f8-514a33a85003', // Founders Running Club :: Porto, Sat 19 Dec
    '3e98d423-f42f-4aa8-8f30-ebe2a44f59f3', // Downtown Shakeout Run and Christmas Wellness Market (Can Run Club), Sat 19 Dec
    '1c52030a-326b-4f2e-aae2-7d1e12672fa2', // Pre-race Carb Party, Sat 19 Dec
    'd331b735-8425-4021-aa2a-286234c5998e', // Porto Yule Run Gathering, Sun 20 Dec
    'f4c3ee4f-afac-4381-9256-86647d5473f9', // The Recovery Party, Sun 20 Dec
  ],
};

/**
 * The spotlight's events still to come (or started in the last 30 minutes), soonest first.
 * Empty when the member has none of its interests, so the section stays hidden.
 */
export const spotlightEvents = (spotlight: Spotlight, events: Event[], profileInterests: string[], now = Date.now()) => {
  if (!spotlight.interestIds.some(id => profileInterests.includes(id))) return [];
  const wanted = new Set(spotlight.eventIds);
  return events
    .filter(e => (wanted.has(e.id) || (e.sections ?? []).includes(spotlight.id)) && e.date.getTime() >= now - 30 * 60 * 1000)
    .sort((a, b) => a.date.getTime() - b.date.getTime());
};

/** Every homefeed section that /curate can add events to. */
export const SPOTLIGHTS: Spotlight[] = [RACE_READY];
