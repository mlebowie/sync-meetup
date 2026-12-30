import { OrganizerLinks, loadOrganizerAvatars, loadOrganizerLinks, organizerKey } from '@/lib/organizerProfiles';
import { supabase } from '@/integrations/supabase/client';
import { SECTION_TAG_PREFIX, sectionsFromTags } from '@/lib/spotlight';
import { Event, Participant, GroupSize, Recurrence } from '@/types/event';
import { toVibe } from '@/lib/vibe';
import { normalizeCategory } from '@/lib/categories';
import { mockParticipants, mockWomenParticipantIds } from '@/data/mockData';
import { startTime24, time24 } from '@/lib/startTime';
import { isMultiDay } from '@/lib/lisbonTime';

export interface EventRow {
  id: string;
  source: string;
  source_url: string;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at?: string | null;
  time_label: string | null;
  venue_name: string | null;
  location: string | null;
  /** Missing until its migration has run. */
  neighbourhood?: string | null;
  image_url: string | null;
  organizer_name: string | null;
  organizer_bio?: string | null;
  host_message?: string | null;
  register_url?: string | null;
  whatsapp_url?: string | null;
  also_on?: string[] | null;
  organizer_url: string | null;
  category: string | null;
  tags: string[] | null;
  price_label: string | null;
  attendee_count: number | null;
  capacity: number | null;
  recurrence: string | null;
  series_key: string | null;
  vibe?: string | null;
  /** Legacy social-energy label, used only when vibe is missing. */
  intensity?: string | null;
  group_size: string | null;
  women_only: boolean | null;
  lgbtq_friendly: boolean | null;
  pet_friendly: boolean | null;
  good_first_event?: boolean | null;
  updated_at: string;
  created_at?: string | null;
  reviewed_at?: string | null;
}

/** SYNC's own picture, so it can't disappear from someone else's site. */
export const FALLBACK_IMAGE = '/og-image.jpg';

/** For an <img>: a photo its site no longer serves becomes the stand-in photo, not an empty box. */
export const standInPhoto = (e: { currentTarget: HTMLImageElement }) => {
  if (!e.currentTarget.src.endsWith(FALLBACK_IMAGE)) e.currentTarget.src = FALLBACK_IMAGE;
};

/** Stable small hash so the same event always gets the same faces/numbers. */
function hash(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h;
}

const womenParticipants = mockParticipants.filter((p) => mockWomenParticipantIds.includes(p.id));

/** Sample attendee faces for admin test mode only; women-only events only ever show women. */
export function sampleFacesFor(id: string, womenOnly = false): Participant[] {
  const pool = womenOnly ? womenParticipants : mockParticipants;
  const h = hash(id);
  const count = Math.min(2 + (h % 3), pool.length);
  const start = h % pool.length;
  return Array.from({ length: count }, (_, i) => pool[(start + i) % pool.length]);
}

function timeLabel(date: Date, raw: string | null): string {
  // Start time only, 24-hour clock ("18:30"), even when the label is a range.
  if (raw && /\d/.test(raw)) return startTime24(raw);
  return time24(date);
}

export function rowToEvent(row: EventRow): Event {
  const date = new Date(row.starts_at);
  const soldOut = (row.tags ?? []).includes('sold-out');
  // Control tags change how the event behaves; they aren't shown as topics.
  const visibleTags = (row.tags ?? []).filter(
    t => t !== 'sold-out' && t !== 'platform-waitlist' && t !== 'sync-partner' && t !== 'featured' && t !== 'no-link' && t !== 'unlisted' && !t.startsWith(SECTION_TAG_PREFIX),
  );
  // Shared only in the organiser's own channels: no outside link, even if the
  // partner's usual sign-up page has been applied to it.
  const noLink = (row.tags ?? []).includes('no-link') || !row.source_url;
  // Only numbers taken from the event's own page; 0 means unknown (nothing is made up).
  // Fullness comes from the curator's sold-out tag, never from these numbers.
  const going = row.attendee_count ?? 0;
  const knownCapacity = row.capacity ?? 0;
  const capacity = soldOut
    ? Math.max(knownCapacity, going, 1)
    : knownCapacity > 0 ? Math.max(knownCapacity, going + 1) : 0;
  // Sold-out events show as full, so the card offers the waitlist instead of registration.
  const attendees = soldOut ? capacity : going;
  const source = (['meetup', 'eventbrite', 'luma', 'agenda-porto', 'porto-coffee-week', 'expat-girls-porto', 'partner', 'fisga', 'ma-to'] as const).includes(
    row.source as 'meetup',
  )
    ? (row.source as Event['source'])
    : 'luma';

  return {
    id: row.id,
    title: row.title,
    description: row.description || `${row.category ?? 'Social'} event in Porto. Details on ${source}.`,
    date,
    endDate: row.ends_at && isMultiDay(row.starts_at, row.ends_at) ? new Date(row.ends_at) : undefined,
    time: timeLabel(date, row.time_label),
    location: row.location || row.venue_name || 'Porto, Portugal',
    venueName: row.venue_name?.trim() || undefined,
    neighbourhood: row.neighbourhood?.trim() || undefined,
    imageUrl: row.image_url || FALLBACK_IMAGE,
    source,
    vibe: toVibe(row.vibe ?? row.intensity),
    groupSize: (row.group_size as GroupSize) ?? 'medium',
    maxParticipants: capacity,
    currentParticipants: attendees,
    // No real attendee list yet: faces are added only in admin test mode (EventsContext).
    participants: [],
    category: normalizeCategory(row.category, row.title),
    tags: visibleTags.length ? visibleTags : [row.category || 'social'],
    partner: (row.tags ?? []).includes('sync-partner'),
    featured: (row.tags ?? []).includes('featured'),
    sections: sectionsFromTags(row.tags ?? []),
    unlisted: (row.tags ?? []).includes('unlisted'),
    // When it went into the feed: published in Curate, else when it was collected.
    addedAt: row.reviewed_at || row.created_at ? new Date((row.reviewed_at || row.created_at) as string) : undefined,
    live: true,
    seriesId: row.series_key ?? undefined,
    recurrence: (row.recurrence as Recurrence) ?? 'one-off',
    womenOnly: row.women_only ?? false,
    lgbtqFriendly: row.lgbtq_friendly ?? false,
    petFriendly: row.pet_friendly ?? false,
    goodFirstEvent: row.good_first_event ?? false,
    trending: attendees > 40,
    soldOut,
    sourceUrl: noLink ? undefined : row.source_url,
    platformWaitlist: soldOut && (row.tags ?? []).includes('platform-waitlist'),
    registerUrl: noLink ? undefined : row.register_url || undefined,
    hostMessage: row.host_message?.trim() || undefined,
    whatsappUrl: row.whatsapp_url || undefined,
    alsoOn: !noLink && row.also_on?.length ? row.also_on : undefined,
    priceLabel: row.price_label ?? undefined,
    organizer: row.organizer_name
      ? {
          id: `org-${hash(row.organizer_name)}`,
          name: row.organizer_name,
          type: 'company',
          // No reviews or hosting history are collected yet, so none are shown (0 = hidden).
          rating: 0,
          reviewCount: 0,
          location: 'Porto, Portugal',
          eventsHosted: 0,
          // Only the host's own words, entered while curating.
          bio: row.organizer_bio?.trim() || undefined,
          social: {},
        }
      : undefined,
  };
}

/** Adds each host's picture and links, where they have been added in /curate. */
export const withHostDetails = (events: Event[], avatars: Map<string, string>, links: Map<string, OrganizerLinks>): Event[] =>
  events.map(e => {
    if (!e.organizer) return e;
    const key = organizerKey(e.organizer.name);
    return {
      ...e,
      organizer: { ...e.organizer, avatar: avatars.get(key) ?? e.organizer.avatar, social: { ...e.organizer.social, ...links.get(key) } },
    };
  });

const loadHostDetails = () => Promise.all([loadOrganizerAvatars(), loadOrganizerLinks()]);

/** Real events collected from Eventbrite, Meetup and Lu.ma. */
export async function fetchLiveEvents(): Promise<{ events: Event[]; updatedAt: Date | null }> {
  const now = new Date().toISOString();
  const cutoff = new Date(Date.now() - 2 * 3600_000).toISOString();
  const hostsLoading = loadHostDetails();
  const { data, error } = await supabase
    .from('events')
    .select('*')
    .eq('review_status', 'approved')
    // Events that started in the last two hours, plus events over several days
    // (a market from 5 to 8 Dec) until their last day ends.
    .or(`starts_at.gte.${cutoff},ends_at.gte.${now}`)
    .order('starts_at', { ascending: true })
    .limit(200);

  if (error) throw error;
  const rows = ((data ?? []) as unknown as EventRow[]).filter(
    (r) => r.starts_at >= cutoff || isMultiDay(r.starts_at, r.ends_at),
  );
  const updated = rows.reduce<number>((max, r) => Math.max(max, new Date(r.updated_at).getTime()), 0);
  return { events: withHostDetails(rows.map(rowToEvent), ...(await hostsLoading)), updatedAt: updated ? new Date(updated) : null };
}

/** Specific events by id, including ones that have ended (for after-event tagging and "Met at"). */
export async function fetchEventsByIds(ids: string[], { approvedOnly = false } = {}): Promise<Event[]> {
  if (!ids.length) return [];
  const query = supabase.from('events').select('*').in('id', ids.slice(0, 200));
  const [{ data, error }, hosts] = await Promise.all([
    // Admins can read rejected and hidden events too; approvedOnly shows them what members see.
    approvedOnly ? query.eq('review_status', 'approved') : query,
    loadHostDetails(),
  ]);
  if (error || !data) return [];
  return withHostDetails((data as unknown as EventRow[]).map(rowToEvent), ...hosts);
}
