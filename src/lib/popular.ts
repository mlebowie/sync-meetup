import { Event } from '@/types/event';

/** Meetup and Lu.ma show how many people are really going; other sites' numbers aren't reliable. */
const COUNTED_SOURCES: Event['source'][] = ['meetup', 'luma'];
export const BUSY_GOING = 8;

/**
 * Popular means registrations are really happening: the curator tagged it sold
 * out, or at least 8 people are going on Meetup or Lu.ma. Sample events keep
 * their own flag.
 */
export const isPopular = (e: Event): boolean => {
  if (!e.live) return !!e.trending;
  if (e.soldOut) return true;
  return COUNTED_SOURCES.includes(e.source) && e.currentParticipants >= BUSY_GOING;
};
