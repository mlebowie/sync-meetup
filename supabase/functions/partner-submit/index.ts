import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';

/**
 * The partner submission page (/submit/<token>). Partners have no account: the
 * token in their link says who they are. Two actions:
 *   info   → the partner's name, to greet them, and whether they may send members-only events
 *   submit → the events they filled in go to Waiting as SYNC partner events. An event
 *            with the id of one they sent earlier updates it, while it is still waiting.
 * Nothing is ever published from here: Emilie approves every event in /curate.
 */
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

/** Abuse limits for a link that anyone holding it can use. */
const MAX_EVENTS_PER_SUBMIT = 15;
const MAX_EVENTS_PER_DAY = 40;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Must match the onboarding interests (src/lib/userProfile.ts). */
const CATEGORIES = [
  'Sports', 'Dance', 'Health & wellness', 'Spirituality', 'Religion', 'Outdoors activities', 'Social networking',
  'Cultural exchange', 'Languages', 'Professional development', 'Tech & AI', 'Music & live events',
  'Arts & culture', 'Dining & cooking', 'Education', 'Games', 'Charity & non-profit', 'Pop-up events',
];
const ENGLISH = ['yes', 'partly', 'no'];
const REPEATS = ['one-off', 'weekly', 'biweekly', 'monthly'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const oneOf = (v: unknown, options: string[]) => (typeof v === 'string' && options.includes(v) ? v : null);
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isTime = (v: unknown): v is string => typeof v === 'string' && /^\d{2}:\d{2}$/.test(v);

/** Porto wall-clock date and time → ISO instant, honouring summer time. */
function lisbonToIso(date: string, time: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const asUtc = Date.UTC(y, m - 1, d, hh, mm);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Lisbon',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(asUtc));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const shown = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return new Date(asUtc - (shown - asUtc)).toISOString();
}

interface Draft {
  source_url: string | null;
  title: string;
  description: string | null;
  date: string | null;
  start_time: string | null;
  end_time: string | null;
  /** Last day of an event over several days (a market from 5 to 8 Dec). */
  last_day: string | null;
  venue_name: string | null;
  location: string | null;
  price_label: string | null;
  english: string | null;
  recurrence: string;
  repeat_until: string | null;
  category: string;
  capacity: number | null;
  registration_url: string | null;
  women_only: boolean;
  lgbtq_friendly: boolean;
  pet_friendly: boolean;
  /** Shown to everyone who registers, as the host's first message in the group chat. */
  host_message: string | null;
  /** Members only (DeHouse coworking members): saved unlisted, opened only from its link. */
  members_only: boolean;
}

const httpUrl = (v: unknown) => {
  const t = text(v, 500);
  return t && /^https?:\/\//i.test(t) ? t : null;
};

function cleanDraft(raw: Record<string, unknown>): Draft {
  return {
    source_url: httpUrl(raw.source_url),
    title: text(raw.title, 200) ?? '',
    description: text(raw.description, 3000),
    date: isDate(raw.date) ? raw.date : null,
    start_time: isTime(raw.start_time) ? raw.start_time : null,
    end_time: isTime(raw.end_time) ? raw.end_time : null,
    last_day: isDate(raw.last_day) && isDate(raw.date) && raw.last_day > raw.date ? raw.last_day : null,
    venue_name: text(raw.venue_name, 200),
    location: text(raw.location ?? raw.address, 300),
    price_label: text(raw.price_label ?? raw.price, 60),
    english: oneOf(raw.english, ENGLISH),
    recurrence: oneOf(raw.recurrence, REPEATS) ?? 'one-off',
    repeat_until: isDate(raw.repeat_until) ? raw.repeat_until : null,
    category: oneOf(raw.category, CATEGORIES) ?? 'Social networking',
    capacity: Number.isInteger(Number(raw.capacity)) && Number(raw.capacity) > 0 ? Math.min(Number(raw.capacity), 100000) : null,
    registration_url: httpUrl(raw.register_url ?? raw.registration_url),
    women_only: raw.women_only === true,
    lgbtq_friendly: raw.lgbtq_friendly === true,
    pet_friendly: raw.pet_friendly === true,
    host_message: text(raw.host_message, 1000),
    members_only: raw.visibility === 'private' || raw.members_only === true,
  };
}

/** Saves a photo the partner attached (data URL) to the public event-images bucket. */
async function savePhoto(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the untyped Deno client
  supabase: any,
  partnerId: string,
  dataUrl: string,
): Promise<string | null> {
  const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/.exec(dataUrl);
  if (!m) return null;
  const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  if (bytes.length > MAX_IMAGE_BYTES) return null;
  const ext = m[1].split('/')[1].replace('jpeg', 'jpg');
  const path = `partners/${partnerId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('event-images').upload(path, bytes, { contentType: m[1] });
  if (error) {
    console.error(`partner-submit: photo upload failed: ${error.message}`);
    return null;
  }
  return supabase.storage.from('event-images').getPublicUrl(path).data.publicUrl;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Send JSON' }, 400);
  }
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  if (!/^[a-z0-9-]{6,60}$/.test(token)) return json({ error: 'This link is not valid' }, 404);

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
  const { data: partner } = await supabase
    .from('partner_organisers')
    .select('*')
    .eq('submit_token', token)
    .maybeSingle();
  if (!partner || !partner.submit_enabled) {
    return json({ error: 'This link is not active. Ask SYNC for a new one.' }, 404);
  }

  const action = body.action;
  // Only partners SYNC switched on (DeHouse) may send members-only events.
  const allowsPrivate = partner.private_events === true;
  if (action === 'info') {
    return json({ partner: partner.name, host_message: partner.host_message ?? null, private_events: allowsPrivate });
  }

  // The partner's standard message to attendees. A database trigger passes the change on to
  // their upcoming events that have no message of their own.
  if (action === 'standard_message') {
    const host_message = text(body.host_message, 1000);
    const { error } = await supabase.from('partner_organisers').update({ host_message }).eq('id', partner.id);
    if (error) return json({ error: 'Could not save your message. Please try again.' }, 500);
    return json({ host_message });
  }

  if (action === 'submit') {
    const incoming = Array.isArray(body.events) ? body.events.slice(0, MAX_EVENTS_PER_SUBMIT) : [];
    if (!incoming.length) return json({ error: 'No events to send' }, 400);

    const since = new Date(Date.now() - 86_400_000).toISOString();
    const { count } = await supabase
      .from('events')
      .select('id', { count: 'exact', head: true })
      .eq('submitted_by', partner.id)
      .gte('created_at', since);
    const newCount = (incoming as Record<string, unknown>[]).filter((e) => !e?.id).length;
    if ((count ?? 0) + newCount > MAX_EVENTS_PER_DAY) {
      return json({ error: 'That is more events than one day allows. Please send the rest tomorrow.' }, 429);
    }

    const saved: string[] = [];
    const problems: string[] = [];
    /** One entry per incoming event, in order, so the form can mark each one. */
    const results: { id?: string; problem?: string; members_only?: boolean }[] = [];
    const fail = (problem: string) => {
      problems.push(problem);
      results.push({ problem });
    };
    for (const raw of incoming as Record<string, unknown>[]) {
      const d = cleanDraft(raw);
      if (!allowsPrivate) d.members_only = false;
      // An event sent earlier and edited after "Back": update it rather than add a copy.
      const editId = typeof raw.id === 'string' && UUID.test(raw.id) ? raw.id : null;
      if (!d.title || !d.date || !d.start_time || !d.description || !d.venue_name || !d.price_label || !d.english) {
        fail(`${d.title || 'An event'}: needs a title, description, date, start time, venue, price and language`);
        continue;
      }
      const startsAt = lisbonToIso(d.date, d.start_time);
      if (new Date(startsAt).getTime() < Date.now()) {
        fail(`${d.title}: the date has already passed`);
        continue;
      }
      // events.source_url is NOT NULL. Both link fields on the form are optional, and some
      // partners (Founders Running Club) only run a WhatsApp group, so fall back to that.
      const sourceUrl = d.source_url ?? d.registration_url ?? partner.register_url ?? partner.whatsapp_url ?? null;
      if (!sourceUrl) {
        fail(`${d.title}: needs a link to the event page or sign-up page`);
        continue;
      }

      let existing: { id: string; review_status: string; image_url: string | null; tags: string[] | null } | null = null;
      if (editId) {
        const { data } = await supabase
          .from('events')
          .select('id, review_status, image_url, tags')
          .eq('id', editId)
          .eq('submitted_by', partner.id)
          .maybeSingle();
        if (!data) {
          fail(`${d.title}: could not find the event you sent earlier`);
          continue;
        }
        if (data.review_status !== 'pending') {
          fail(`${d.title}: already reviewed by SYNC, so it can't be changed here. Message SYNC with the change.`);
          continue;
        }
        existing = data;
      }

      // On an edit, the photo is only sent again when the partner changed it.
      const newPhoto = typeof raw.photo === 'string' ? await savePhoto(supabase, partner.id, raw.photo) : null;
      const photo = newPhoto ?? (existing && raw.keep_photo === true ? existing.image_url : null);
      const notes = ['Sent by the partner; check before publishing'];
      if (existing) notes.push('Edited by the partner');
      if (d.members_only) notes.push(`${partner.name} members only (private link)`);
      if (d.english !== 'yes') notes.push(d.english === 'no' ? 'Not in English' : 'Check the language');
      if (!photo) notes.push('No photo');

      const fields = {
        source_url: sourceUrl,
        register_url: d.registration_url ?? partner.register_url ?? null,
        whatsapp_url: partner.whatsapp_url,
        title: d.title,
        description: d.description,
        starts_at: startsAt,
        // Over several days it ends at closing time on the last day; an end
        // earlier than the start (23:00–01:00) runs past midnight.
        ends_at: d.last_day
          ? lisbonToIso(d.last_day, d.end_time ?? '23:59')
          : d.end_time
            ? (() => {
                const e = lisbonToIso(d.date!, d.end_time!);
                return e > startsAt ? e : new Date(new Date(e).getTime() + 86_400_000).toISOString();
              })()
            : null,
        time_label: d.end_time ? `${d.start_time}–${d.end_time}` : d.start_time,
        venue_name: d.venue_name,
        location: d.location ?? d.venue_name ?? 'Porto',
        image_url: photo,
        organizer_name: partner.name,
        organizer_bio: partner.bio,
        category: d.category,
        price_label: d.price_label,
        capacity: d.capacity,
        recurrence: d.recurrence,
        repeat_until: d.recurrence !== 'one-off' ? d.repeat_until : null,
        women_only: d.women_only,
        lgbtq_friendly: d.lgbtq_friendly,
        pet_friendly: d.pet_friendly,
        // Only sent when written, so submissions keep working if this deploys before the column exists.
        // An edit that clears it sends null, so the partner's standard message fills back in.
        ...(d.host_message ? { host_message: d.host_message } : existing ? { host_message: null } : {}),
        review_note: notes.join(' · ').slice(0, 200),
      };

      // Members only → 'unlisted': out of the feed and search, opened from its link.
      const baseTags = existing?.tags ?? ['sync-partner'];
      const tags = d.members_only
        ? Array.from(new Set([...baseTags.filter((t) => t !== 'featured'), 'unlisted']))
        : baseTags.filter((t) => t !== 'unlisted');

      const { data: row, error } = existing
        ? await supabase
            .from('events')
            .update({ ...fields, tags, updated_at: new Date().toISOString() })
            .eq('id', existing.id)
            .eq('review_status', 'pending')
            .select('id')
            .maybeSingle()
        : await supabase
            .from('events')
            .insert({
              ...fields,
              source: 'partner',
              source_event_id: `submit:${partner.id}:${crypto.randomUUID()}`,
              tags,
              classified: true,
              review_status: 'pending',
              submitted_by: partner.id,
            })
            .select('id')
            .single();
      if (error || !row) {
        console.error(`partner-submit ${existing ? 'update' : 'insert'} failed: ${error?.message ?? 'no row'}`);
        fail(`${d.title}: could not be saved`);
      } else {
        saved.push(d.title);
        results.push({ id: row.id, ...(d.members_only ? { members_only: true } : {}) });
      }
    }
    return json({ saved, problems, results });
  }

  return json({ error: 'Unknown action' }, 400);
});
