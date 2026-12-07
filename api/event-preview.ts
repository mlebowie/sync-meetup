import { applyPreview, previewTags, type PreviewEvent } from '../src/lib/eventPreview';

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
    if (event) html = applyPreview(indexHtml, previewTags(event, SITE_URL));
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
