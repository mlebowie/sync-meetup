import { supabase } from '@/integrations/supabase/client';
import { isDbId, toPerson } from '@/lib/connectionsDb';
import type { Participant } from '@/types/event';

/**
 * Who's going: members registered on SYNC for each event (migration 20261211150000_event_going).
 * Signed-in members only; first name and photo, up to 50 per event, plus the total.
 */
export interface Going {
  people: Participant[];
  count: number;
}

export interface GoingRow {
  event_id: string;
  user_id: string;
  first_name: string | null;
  photo: string | null;
  going_count: number;
  /** Past published events this person registered for (migration 20261215120000). */
  attended_count?: number | null;
  /** How many of those past events the signed-in member registered for too. */
  shared_count?: number | null;
}

export function groupGoing(rows: GoingRow[]): Map<string, Going> {
  const map = new Map<string, Going>();
  rows.forEach((r) => {
    const g = map.get(r.event_id) ?? { people: [], count: r.going_count };
    g.people.push({ ...toPerson(r.user_id, r.first_name, r.photo), totalAttended: r.attended_count ?? undefined, sharedEvents: r.shared_count ?? undefined });
    g.count = Math.max(g.count, r.going_count);
    map.set(r.event_id, g);
  });
  return map;
}

export async function fetchGoing(eventIds: string[]): Promise<Map<string, Going> | null> {
  const ids = [...new Set(eventIds.filter(isDbId))].slice(0, 400);
  if (!ids.length) return new Map();
  const { data, error } = await supabase.rpc('event_going', { p_event_ids: ids });
  if (error || !data) return null;
  return groupGoing(data as GoingRow[]);
}

/** The card's "going" number: SYNC registrations, or the source site's count when that is higher. */
export const goingCount = (sourceCount: number, going: Going | undefined) => Math.max(sourceCount, going?.count ?? 0);
