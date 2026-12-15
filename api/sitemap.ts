/** sitemap.xml: the homepage, the calendar and every approved upcoming event. Served at /sitemap.xml via vercel.json. */

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://vjpfecyfzsycazlktajk.supabase.co';
const SUPABASE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_1L7_Ijna_l66WGdA7_sx_Q_1gkL-kY3';
const SITE_URL = 'https://www.sync-meetup.app';

export async function GET(): Promise<Response> {
  const urls = [`${SITE_URL}/`, `${SITE_URL}/calendar`];
  try {
    const query = new URLSearchParams({
      review_status: 'eq.approved',
      starts_at: `gte.${new Date().toISOString()}`,
      select: 'id',
      order: 'starts_at.asc',
      limit: '1000',
    });
    const res = await fetch(`${SUPABASE_URL}/rest/v1/events?${query}`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
    });
    if (res.ok) {
      const rows = (await res.json()) as { id: string }[];
      for (const row of rows) urls.push(`${SITE_URL}/?event=${row.id}`); // or /e/${row.id} if you used that path in Step 1
    }
  } catch {
    // still serve the homepage and calendar
  }
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${u}</loc></url>`)
    .join('\n')}\n</urlset>\n`;
  return new Response(body, {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=3600',
    },
  });
}
