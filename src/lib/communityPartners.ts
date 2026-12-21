import { supabase } from '@/integrations/supabase/client';
import { Event } from '@/types/event';
import { organizerKey } from '@/lib/organizerProfiles';

/** A partner as the home page shows it: nothing private (links and settings stay in /curate). */
export interface CommunityPartner {
  name: string;
  bio: string | null;
  /** Where they meet: one neighbourhood, or "Various locations". */
  neighbourhood: string | null;
}

/** Partners that always have a pill on the home page; none until the migration has run. */
export const loadCommunityPartners = async (): Promise<CommunityPartner[]> => {
  const { data, error } = await supabase.rpc('community_partners');
  if (error) return [];
  return (data ?? []) as CommunityPartner[];
};

const hostedBy = (name: string) => {
  const key = organizerKey(name);
  return (e: Event) => organizerKey(e.organizer?.name ?? '') === key;
};

export const eventsOfPartner = (events: Event[], name: string) => events.filter(hostedBy(name));

/** Partners with events first (most events, then by name), then the rest A to Z. */
export const partnerPills = (withEvents: string[], partners: CommunityPartner[]): string[] => {
  const listed = new Set(withEvents.map(organizerKey));
  const rest = partners
    .map(p => p.name)
    .filter(name => !listed.has(organizerKey(name)))
    .sort((a, b) => a.localeCompare(b));
  return [...withEvents, ...rest];
};

/** "6 upcoming dates · Every Saturday"; the day only when every date repeats weekly on it. */
export const datesLine = (upcoming: Event[]): string => {
  if (upcoming.length === 0) return 'No upcoming events right now';
  const count = `${upcoming.length} upcoming ${upcoming.length === 1 ? 'date' : 'dates'}`;
  const days = new Set(
    upcoming.map(e => e.date.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'Europe/Lisbon' })),
  );
  const weekly = days.size === 1 && upcoming.every(e => e.recurrence === 'weekly');
  return weekly ? `${count} · Every ${[...days][0]}` : count;
};

/** Where a partner meets when SYNC has no partner entry for them: worked out from their events. */
export const neighbourhoodOf = (upcoming: Event[]): string | null => {
  const areas = new Set(upcoming.map(e => e.neighbourhood).filter(Boolean));
  return areas.size > 1 ? 'Various locations' : ([...areas][0] ?? null);
};
