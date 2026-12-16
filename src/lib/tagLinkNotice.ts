import { supabase } from '@/integrations/supabase/client';

/**
 * A "Tag people" link (/?tag=<event id>) only opens tagging for members on that event's attendee
 * list, between the event's end and 72 hours later. Anyone else used to land on the home page with
 * no word about why. This says why, in one toast.
 */

export interface TagLinkEventRow {
  title: string;
  starts_at: string;
  ends_at: string | null;
}

export interface TagLinkNotice {
  title: string;
  description: string;
}

const WINDOW_MS = 72 * 3600_000;

// Same rule as event_effective_end() in the database: no published end means start + 3 hours.
const effectiveEnd = (row: TagLinkEventRow) =>
  row.ends_at ? new Date(row.ends_at) : new Date(new Date(row.starts_at).getTime() + 3 * 3600_000);

const when = (d: Date) =>
  new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Lisbon',
  }).format(d);

export function tagLinkNotice(row: TagLinkEventRow | null, now = Date.now()): TagLinkNotice {
  if (!row) {
    return {
      title: "This tagging link isn't active",
      description: 'The event may have been removed. Your home feed has what is coming up next.',
    };
  }
  const end = effectiveEnd(row);
  if (now < end.getTime()) {
    return {
      title: `Tagging for ${row.title} opens after the event`,
      description: `Come back to this link from ${when(end)}. It stays open for 72 hours.`,
    };
  }
  const closes = new Date(end.getTime() + WINDOW_MS);
  if (now > closes.getTime()) {
    return {
      title: `Tagging for ${row.title} has closed`,
      description: `It closed on ${when(closes)}, 72 hours after the event. Catch the next one to meet new faces.`,
    };
  }
  return {
    title: `This link is for people who checked in at ${row.title}`,
    description:
      'Only members who tapped Attend or checked in at the event can tag who they met. Next time, tap Attend before you go.',
  };
}

export async function loadTagLinkNotice(eventId: string): Promise<TagLinkNotice> {
  const { data } = await supabase
    .from('events')
    .select('title, starts_at, ends_at')
    .eq('id', eventId)
    .maybeSingle();
  return tagLinkNotice((data as TagLinkEventRow | null) ?? null);
}
