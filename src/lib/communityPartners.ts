import { supabase } from '@/integrations/supabase/client';
import { Event } from '@/types/event';
import { organizerKey } from '@/lib/organizerProfiles';

/** A partner as the home page shows it: nothing private (ticket links and settings stay in /curate). */
export interface CommunityPartner {
  name: string;
  bio: string | null;
  /** Where they meet: one neighbourhood, or "Various locations". */
  neighbourhood: string | null;
  /** Other names the same organiser runs events under (Can Track Club is Can Run Club). */
  other_names?: string[];
  /** Added in /curate; the host card leaves out whichever is missing. */
  logo_url?: string | null;
  photo_url?: string | null;
  website_url?: string | null;
  /** The handle, without @. */
  instagram?: string | null;
}

/** Partners that always have a pill on the home page; none until the migration has run. */
export const loadCommunityPartners = async (): Promise<CommunityPartner[]> => {
  const { data, error } = await supabase.rpc('community_partners');
  if (error) return [];
  return (data ?? []) as CommunityPartner[];
};

/** The partner an organiser name belongs to, by its own name or one of its other names. */
export const findPartner = (name: string, partners: CommunityPartner[]) => {
  const key = organizerKey(name);
  return partners.find(p => [p.name, ...(p.other_names ?? [])].some(n => organizerKey(n) === key));
};

/** A partner's events, including those under its other names. */
export const eventsOfPartner = (events: Event[], name: string, partners: CommunityPartner[] = []) => {
  const names = [name, ...(findPartner(name, partners)?.other_names ?? [])].map(organizerKey);
  return events.filter(e => names.includes(organizerKey(e.organizer?.name ?? '')));
};

/** Partners with events first (most events, then by name), then the rest A to Z. */
export const partnerPills = (withEvents: string[], partners: CommunityPartner[]): string[] => {
  // Two names of one organiser share a pill.
  const active = [...new Set(withEvents.map(name => findPartner(name, partners)?.name ?? name))];
  const listed = new Set(active.map(organizerKey));
  const rest = partners
    .map(p => p.name)
    .filter(name => !listed.has(organizerKey(name)))
    .sort((a, b) => a.localeCompare(b));
  return [...active, ...rest];
};

/** "Every Saturday", only when every date repeats weekly on that day. */
export const weeklyDay = (upcoming: Event[]): string | null => {
  const days = new Set(
    upcoming.map(e => e.date.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'Europe/Lisbon' })),
  );
  return days.size === 1 && upcoming.every(e => e.recurrence === 'weekly') ? `Every ${[...days][0]}` : null;
};

/** "6 upcoming dates · Every Saturday". */
export const datesLine = (upcoming: Event[]): string => {
  if (upcoming.length === 0) return 'No upcoming events right now';
  const count = `${upcoming.length} upcoming ${upcoming.length === 1 ? 'date' : 'dates'}`;
  const day = weeklyDay(upcoming);
  return day ? `${count} · ${day}` : count;
};

/** Where a partner meets when SYNC has no partner entry for them: worked out from their events. */
export const neighbourhoodOf = (upcoming: Event[]): string | null => {
  const areas = new Set(upcoming.map(e => e.neighbourhood).filter(Boolean));
  return areas.size > 1 ? 'Various locations' : ([...areas][0] ?? null);
};
