import { Event } from '@/types/event';

/**
 * What a host's profile can show from their real events in SYNC: the categories they run
 * (most frequent first) and their event photos. Nothing is invented when they have none.
 */
export function hostProfileFromEvents(hostName: string, events: Event[]): { types: string[]; photos: string[] } {
  const name = hostName.trim().toLowerCase();
  const theirs = events.filter((e) => e.live && e.organizer?.name?.trim().toLowerCase() === name);
  const counts = new Map<string, number>();
  for (const e of theirs) if (e.category) counts.set(e.category, (counts.get(e.category) ?? 0) + 1);
  const types = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([category]) => category);
  const photos = [...new Set(theirs.map((e) => e.imageUrl).filter((u): u is string => !!u && /^https?:\/\//.test(u)))].slice(0, 8);
  return { types, photos };
}
