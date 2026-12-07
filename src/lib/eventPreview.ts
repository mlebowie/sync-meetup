/**
 * Link previews for shared event links (/?event=<id>). WhatsApp, Instagram and other apps read the page's
 * meta tags without running the app, so the server writes the event's own title, details and photo into
 * index.html before sending it. Pure functions here; the Vercel function is api/event-preview.ts.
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

export function previewTags(event: PreviewEvent, siteUrl: string): PreviewTags {
  const place = event.venue_name || event.location;
  const facts = [previewWhen(event.starts_at), place, event.price_label].filter(Boolean).join(' · ');
  const summary = previewSummary(event.description);
  return {
    title: `${event.title} · SYNC`,
    description: summary ? `${facts}. ${summary}` : facts,
    image: /^https?:\/\//.test(event.image_url ?? '') ? event.image_url : null,
    url: `${siteUrl.replace(/\/$/, '')}/?event=${event.id}`,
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
  if (tags.image) {
    for (const key of ['og:image', 'twitter:image']) html = setMeta(html, key, tags.image);
    html = setMeta(html, 'og:image:alt', tags.title.replace(/ · SYNC$/, ''));
    // The site image's size no longer applies; apps measure the event photo themselves.
    html = html.replace(/\s*<meta\s+property="og:image:(?:width|height)"[^>]*>/gi, '');
  }
  return html;
}
