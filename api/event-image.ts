/**
 * The picture in an event's link preview (/api/event-image?id=<event id>): the event's own photo over a dusty
 * pink band with the SYNC logo, 1200×630. A JPEG, because WhatsApp skips previews with a large image file.
 * The title, date and place are not drawn on it: apps show those next to the picture (see event-preview.ts).
 */
import sharp from 'sharp';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://vjpfecyfzsycazlktajk.supabase.co';
const SUPABASE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_1L7_Ijna_l66WGdA7_sx_Q_1gkL-kY3';

export const WIDTH = 1200;
export const HEIGHT = 630;
const BAND = 124;
const PHOTO_HEIGHT = HEIGHT - BAND;
const BLUSH = '#EBD3D3';
const MAX_BYTES = 15 * 1024 * 1024;

/** The event's photo and the SYNC wordmark as one 1200×630 JPEG. */
export async function composeEventImage(photo: Buffer, wordmark: Buffer): Promise<Buffer> {
  // Turned the right way up first, so phone photos are measured as people see them.
  const upright = await sharp(photo).rotate().flatten({ background: BLUSH }).toBuffer({ resolveWithObject: true });
  const wide = upright.info.width / upright.info.height >= 2;

  // Panoramas fill the frame. Everything else (photos, posters, Instagram posts) is shown whole, over a
  // blurred copy of itself, so no text or face is cut off.
  let picture = sharp(upright.data).resize(WIDTH, PHOTO_HEIGHT, { fit: 'cover' });
  if (!wide) {
    const whole = await sharp(upright.data).resize(WIDTH, PHOTO_HEIGHT, { fit: 'inside' }).toBuffer();
    picture = picture.blur(28).modulate({ brightness: 0.7 }).composite([{ input: whole, gravity: 'centre' }]);
  }
  const logo = await sharp(wordmark).trim().resize({ height: 60 }).toBuffer({ resolveWithObject: true });

  return sharp({ create: { width: WIDTH, height: HEIGHT, channels: 3, background: BLUSH } })
    .composite([
      { input: await picture.png().toBuffer(), left: 0, top: 0 },
      {
        input: logo.data,
        left: Math.round((WIDTH - logo.info.width) / 2),
        top: PHOTO_HEIGHT + Math.round((BAND - logo.info.height) / 2),
      },
    ])
    .jpeg({ quality: 78, mozjpeg: true })
    .toBuffer();
}

async function fetchImage(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
  if (!res.ok) throw new Error(`image ${res.status}`);
  if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) throw new Error('image too large');
  return Buffer.from(await res.arrayBuffer());
}

async function photoUrl(id: string): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const query = new URLSearchParams({ id: `eq.${id}`, review_status: 'eq.approved', select: 'image_url' });
  const res = await fetch(`${SUPABASE_URL}/rest/v1/events?${query}`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
  });
  if (!res.ok) return null;
  const rows = (await res.json()) as { image_url: string | null }[];
  return rows[0]?.image_url?.startsWith('https://') ? rows[0].image_url : null;
}

const jpeg = (body: Buffer, cache: string) =>
  new Response(new Uint8Array(body), { headers: { 'content-type': 'image/jpeg', 'cache-control': cache } });

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  try {
    const photo = await photoUrl(url.searchParams.get('id') ?? '');
    if (photo) {
      const [picture, wordmark] = await Promise.all([
        fetchImage(photo),
        fetchImage(new URL('/sync-wordmark-ruby.png', url.origin).toString()),
      ]);
      // The link carries the photo's version (v=…), so a new photo gets a new address.
      return jpeg(await composeEventImage(picture, wordmark), 'public, max-age=86400, s-maxage=2592000');
    }
  } catch {
    // the photo is gone or can't be read: SYNC's own picture below
  }
  return jpeg(await fetchImage(new URL('/og-image.jpg', url.origin).toString()), 'public, max-age=0, s-maxage=600');
}
