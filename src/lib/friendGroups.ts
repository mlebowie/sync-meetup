import { format } from 'date-fns';

/** Ways to sort the Friends list: by latest chat, or grouped by where or when you met. */
export type FriendOrder = 'latest' | 'event' | 'month';
export const FRIEND_ORDERS: { id: FriendOrder; label: string }[] = [
  { id: 'latest', label: 'Latest chat' },
  { id: 'event', label: 'Event' },
  { id: 'month', label: 'Month' },
];

/** No title: connected, but the event is no longer in SYNC. The date is then the day you connected. */
export type Met = { title: string | null; date: Date } | null;

/**
 * The list under its headings, most recently met first. People inside a heading keep the order they
 * came in (latest chat first). "Other" (no event to name) goes last.
 */
export const groupFriends = (
  ids: string[],
  metOf: (id: string) => Met,
  by: FriendOrder,
): { label: string | null; ids: string[] }[] => {
  if (by === 'latest') return ids.length ? [{ label: null, ids }] : [];
  const groups = new Map<string, { ids: string[]; latest: number }>();
  ids.forEach(id => {
    const met = metOf(id);
    const label = !met || (by === 'event' && !met.title) ? 'Other' : by === 'event' ? met.title! : format(met.date, 'MMMM yyyy');
    const group = groups.get(label) ?? { ids: [], latest: -Infinity };
    group.ids.push(id);
    if (met && label !== 'Other') group.latest = Math.max(group.latest, met.date.getTime());
    groups.set(label, group);
  });
  return [...groups].sort((a, b) => b[1].latest - a[1].latest).map(([label, g]) => ({ label, ids: g.ids }));
};
