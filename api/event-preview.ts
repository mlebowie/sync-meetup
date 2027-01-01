/**
 * Link previews for shared event links (/?event=<id>). WhatsApp, Instagram and other apps read the page's
 * meta tags without running the app, so the server writes the event's own title, details and photo into
 * index.html before sending it. Self-contained on purpose: the site runs as ES modules, where a Vercel function
 * cannot load another .ts file by an extensionless import.
 */

export interface PreviewEvent {
  id: string;
  title: string;
  description: string | null;
  image_url: string | null;
  starts_at: string;
  venue_name: string | null;
  location: string | null;
  price_label: string | null;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** "Sat 12 Dec · 10:00", in Porto time. */
export function previewWhen(startsAt: string): string {
  const d = new Date(startsAt);
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Lisbon',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(d);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Lisbon',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(d);
  return `${day.replace(',', '')} · ${time}`;
}

/** The first sentences of the description, cut at a word near `max` characters. */
export function previewSummary(text: string | null, max = 160): string {
  const flat = (text ?? '').replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 20)).replace(/[\s,.;:–-]+$/, '')}…`;
}

export interface PreviewTags {
  title: string;
  description: string;
  image: string | null;
  url: string;
}

/** A short fingerprint of the photo's address, so apps fetch the picture again when the photo changes. */
export function imageVersion(imageUrl: string): string {
  let hash = 5381;
  for (let i = 0; i < imageUrl.length; i++) hash = ((hash * 33) ^ imageUrl.charCodeAt(i)) >>> 0;
  return hash.toString(36);
}

export function previewTags(event: PreviewEvent, siteUrl: string): PreviewTags {
  const place = event.venue_name || event.location;
  const facts = [previewWhen(event.starts_at), place, event.price_label].filter(Boolean).join(' · ');
  const summary = previewSummary(event.description);
  const site = siteUrl.replace(/\/$/, '');
  return {
    title: `${event.title} · SYNC`,
    description: summary ? `${facts}. ${summary}` : facts,
    // The photo with the SYNC logo under it, drawn by event-image.ts.
    image: event.image_url?.startsWith('https://')
      ? `${site}/api/event-image?id=${event.id}&v=${imageVersion(event.image_url)}`
      : null,
    url: `${site}/?event=${event.id}`,
  };
}

/** Sets content="…" on the meta tag with this property or name, if the page has one. */
function setMeta(html: string, key: string, value: string): string {
  const re = new RegExp(`(<meta\\s+(?:property|name)="${key.replace(/:/g, '\\:')}"\\s+content=")[^"]*(")`, 'i');
  return html.replace(re, `$1${escapeHtml(value)}$2`);
}

/** index.html with the event's title, description, link and photo in its head. */
export function applyPreview(indexHtml: string, tags: PreviewTags): string {
  let html = indexHtml.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(tags.title)}</title>`);
  for (const key of ['description', 'og:description', 'twitter:description']) html = setMeta(html, key, tags.description);
  for (const key of ['og:title', 'twitter:title']) html = setMeta(html, key, tags.title);
  html = setMeta(html, 'og:url', tags.url);
  html = html.replace(/<link rel="canonical" href="[^"]*"\s*\/?>/i, `<link rel="canonical" href="${escapeHtml(tags.url)}" />`);
  if (tags.image) {
    for (const key of ['og:image', 'twitter:image']) html = setMeta(html, key, tags.image);
    html = setMeta(html, 'og:image:alt', tags.title.replace(/ · SYNC$/, ''));
    // The size tags in index.html (1200×630) hold for the event picture too.
  }
  return html;
}

/** schema.org Event data for crawlers and AI search, as a script tag for the page's head. */
export function eventJsonLd(event: PreviewEvent, url: string): string {
  const place = event.venue_name || event.location;
  const data: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.title,
    startDate: event.starts_at,
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    url,
  };
  if (event.description) data.description = previewSummary(event.description, 500);
  if (place) data.location = { '@type': 'Place', name: place, address: event.location || place };
  if (/^https?:\/\//.test(event.image_url ?? '')) data.image = [event.image_url];
  if (/free|gr[aá]tis/i.test(event.price_label ?? '')) {
    data.offers = { '@type': 'Offer', price: 0, priceCurrency: 'EUR', url };
  }
  // Escaping "<" means text in an event can never close the script tag.
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}

/**
 * Serves index.html for a shared event link (/?event=<id>, routed here by vercel.json) with that event's
 * title, details and photo as the link preview. The app itself loads exactly as usual. Anything that goes
 * wrong falls back to the normal page.
 */

// Public values (also in .env and the app bundle); the env vars win when set on Vercel.
const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://vjpfecyfzsycazlktajk.supabase.co';
const SUPABASE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_1L7_Ijna_l66WGdA7_sx_Q_1gkL-kY3';
const SITE_URL = 'https://www.sync-meetup.app';

async function fetchEvent(id: string): Promise<PreviewEvent | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const query = new URLSearchParams({
    id: `eq.${id}`,
    review_status: 'eq.approved',
    select: 'id,title,description,image_url,starts_at,venue_name,location,price_label',
  });
  const res = await fetch(`${SUPABASE_URL}/rest/v1/events?${query}`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
  });
  if (!res.ok) return null;
  const rows = (await res.json()) as PreviewEvent[];
  return rows[0] ?? null;
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const indexRes = await fetch(new URL('/index.html', url.origin));
  const indexHtml = await indexRes.text();
  let html = indexHtml;
  try {
    const event = await fetchEvent(url.searchParams.get('id') ?? '');
    if (event) {
      const tags = previewTags(event, SITE_URL);
      html = applyPreview(indexHtml, tags).replace('</head>', `${eventJsonLd(event, tags.url)}\n  </head>`);
    }
  } catch {
    // keep the normal page
  }
  return new Response(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      // Apps cache previews themselves; a short cache here keeps edits to the event showing up soon.
      'cache-control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=600',
    },
  });
}
