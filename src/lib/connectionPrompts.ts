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

/** Days without a message before a conversation counts as gone quiet. */
export const QUIET_DAYS = 3;

/** Both people have written, and nobody has for a few days: time to suggest a plan. */
export const hasGoneQuiet = (
  messages: { authorId: string; timestamp: Date }[],
  myId: string,
  now = new Date(),
): boolean => {
  if (!messages.some(m => m.authorId === myId) || !messages.some(m => m.authorId !== myId)) return false;
  const last = Math.max(...messages.map(m => new Date(m.timestamp).getTime()));
  return now.getTime() - last >= QUIET_DAYS * DAY_MS;
};

/**
 * What to suggest when a conversation has gone quiet: the best match for where you met, then one
 * from the interests you share. Without a shared one, up to two from where you met.
 */
export const quietPlanEvents = <E extends PlanCandidate>(fromWhereYouMet: E[], shared: E[], now = new Date()): E[] => {
  const met = withinWeek(fromWhereYouMet, now);
  const title = met[0]?.title.trim().toLowerCase();
  const other = withinWeek(shared, now).find(e => e.title.trim().toLowerCase() !== title);
  return other ? [...met.slice(0, 1), other] : met;
};

/** Events close enough to plan for this week. */
export const withinWeek = <E extends { date: Date }>(events: E[], now = new Date()): E[] =>
  events.filter(e => e.date.getTime() - now.getTime() < 7 * DAY_MS);
