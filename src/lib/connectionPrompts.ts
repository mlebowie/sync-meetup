/**
 * The first chat between two new connections: conversation ideas drawn from the event where they
 * met (its interest category), and a gentle nudge to make plans within the week while it's fresh.
 */
import { format, isToday, isTomorrow } from 'date-fns';
import { activityFor, conversationPrompts } from '../../supabase/functions/_shared/conversationPrompts';

export { conversationPrompts };

export interface PlanCandidate {
  id: string;
  title: string;
  category: string;
  date: Date;
  seriesId?: string;
}

/**
 * Up to two events to suggest going to together: first the next date of the same series, or else the
 * next event of the same activity (another run after a run club), then another event in the same
 * category. Only events still ahead, never the one where you met.
 */
export const planEvents = <E extends PlanCandidate>(
  events: E[],
  met: { eventId: string; title: string; category?: string; seriesId?: string },
  now = new Date(),
): E[] => {
  const ahead = events
    .filter(e => e.id !== met.eventId && e.date.getTime() > now.getTime())
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  const activity = activityFor(met.title);
  const same =
    (met.seriesId && ahead.find(e => e.seriesId === met.seriesId)) ||
    (activity && ahead.find(e => activity.match.test(e.title))) ||
    undefined;
  const sameCategory = ahead.find(e => e !== same && !!met.category && e.category === met.category);
  return [same, sameCategory].filter((e): e is E => !!e);
};

export interface NextEvent {
  title: string;
  date: Date;
}

/** "Want to go to Sunset Hike together? It's on Sunday 6 Dec." (today / tomorrow when close). */
export const planInvite = ({ title, date }: NextEvent) => {
  const name = title.trim().replace(/[\s!.?:]+$/, '');
  const when = isToday(date) ? 'today' : isTomorrow(date) ? 'tomorrow' : `on ${format(date, 'EEEE d MMM')}`;
  return `Want to go to ${name} together? It's ${when}.`;
};

/** How long new connections have to reach out while it's fresh. */
export const REACH_OUT_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Days left in the week after connecting (negative once the week has passed). */
export const reachOutDaysLeft = (connectedAt: Date, now = new Date()): number =>
  REACH_OUT_DAYS - Math.floor((now.getTime() - new Date(connectedAt).getTime()) / DAY_MS);

/** Short label for the reminder: "5 days left", "Last day", or null once the week is over. */
export const daysLeftLabel = (daysLeft: number): string | null => {
  if (daysLeft > 1) return `${daysLeft} days left`;
  if (daysLeft === 1) return 'Last day';
  return null;
};
