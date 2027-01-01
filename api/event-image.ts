/**
 * The picture in an event's link preview (/api/event-image?id=<event id>): the event's own photo, 1200×630,
 * under a dark wine tint with the SYNC pins in the middle. A JPEG, because WhatsApp skips previews with a large image file.
 * The title, date and place are not drawn on it: apps show those next to the picture (see event-preview.ts).
 *
 * With &format=story it is the 1080×1920 background of an Instagram story instead: the whole photo with the pins
 * above it. The app writes the title, date and place under it (src/lib/storyPicture.ts), where SYNC's font is loaded.
 */
import sharp from 'sharp';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://vjpfecyfzsycazlktajk.supabase.co';
const SUPABASE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_1L7_Ijna_l66WGdA7_sx_Q_1gkL-kY3';

export const WIDTH = 1200;
export const HEIGHT = 630;
const PINS_HEIGHT = 340;
/** The hero's deep wine, hsl(340 60% 11%), lighter here so the event's photo stays recognisable. */
const TINT = { r: 45, g: 11, b: 22, alpha: 0.5 };
const BLUSH = '#EBD3D3';
const MAX_BYTES = 15 * 1024 * 1024;

/** The event's photo with the SYNC pins (public/icon-512.png) over the middle, as a JPEG. */
export async function composeEventImage(photo: Buffer, pins: Buffer): Promise<Buffer> {
  // Turned the right way up first, so phone photos are measured as people see them.
  const upright = await sharp(photo).rotate().flatten({ background: BLUSH }).toBuffer({ resolveWithObject: true });
  const wide = upright.info.width / upright.info.height >= 1.7;

  // Widescreen photos fill the frame. Everything else (photos, posters, Instagram posts) is shown whole, over
  // a blurred copy of itself, so no text or face is cut off.
  let picture = sharp(upright.data).resize(WIDTH, HEIGHT, { fit: 'cover' });
  if (!wide) {
    const whole = await sharp(upright.data).resize(WIDTH, HEIGHT, { fit: 'inside' }).toBuffer();
    picture = picture.blur(28).modulate({ brightness: 0.7 }).composite([{ input: whole, gravity: 'centre' }]);
  }

  const symbol = await sharp(pins).trim().resize({ height: PINS_HEIGHT }).toBuffer();
  return sharp(await picture.png().toBuffer())
    .composite([
      { input: { create: { width: WIDTH, height: HEIGHT, channels: 4, background: TINT } } },
      { input: symbol, gravity: 'centre' },
    ])
    .jpeg({ quality: 78, mozjpeg: true })
    .toBuffer();
}

export const STORY = { width: 1080, height: 1920, photoTop: 472, photoWidth: 920, photoHeight: 680 };

/** A story's background: the whole photo (or, without one, just the pins) over a blurred, wine-dark copy of itself. */
export async function composeStoryImage(photo: Buffer | null, pins: Buffer): Promise<Buffer> {
  const { width, height, photoTop, photoWidth, photoHeight } = STORY;
  const symbol = (h: number) => sharp(pins).trim().resize({ height: h }).png().toBuffer({ resolveWithObject: true });
  const centred = (w: number) => Math.round((width - w) / 2);

  if (!photo) {
    const big = await symbol(480);
    return sharp({ create: { width, height, channels: 3, background: '#2D0B16' } })
      .composite([{ input: big.data, left: centred(big.info.width), top: photoTop + (photoHeight - 480) / 2 }])
      .jpeg({ quality: 84, mozjpeg: true })
      .toBuffer();
  }

  const upright = await sharp(photo).rotate().flatten({ background: BLUSH }).toBuffer();
  const sized = await sharp(upright).resize(photoWidth, photoHeight, { fit: 'inside' }).toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = sized.info;
  const corners = Buffer.from(`<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="32"/></svg>`);
  const rounded = await sharp(sized.data).ensureAlpha().composite([{ input: corners, blend: 'dest-in' }]).png().toBuffer();
  const small = await symbol(136);
  const backdrop = await sharp(upright).resize(width, height, { fit: 'cover' }).blur(56).png().toBuffer();
  return sharp(backdrop)
    .composite([
      { input: { create: { width, height, channels: 4, background: { ...TINT, alpha: 0.72 } } } },
      { input: small.data, left: centred(small.info.width), top: 260 },
      { input: rounded, left: centred(w), top: photoTop + Math.round((photoHeight - h) / 2) },
    ])
    .jpeg({ quality: 84, mozjpeg: true })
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
  const pinsUrl = new URL('/icon-512.png', url.origin).toString();
  if (url.searchParams.get('format') === 'story') {
    const pins = await fetchImage(pinsUrl);
    try {
      const photo = await photoUrl(url.searchParams.get('id') ?? '');
      if (photo) return jpeg(await composeStoryImage(await fetchImage(photo), pins), 'public, max-age=86400, s-maxage=2592000');
    } catch {
      // the photo is gone or can't be read: the pins on their own below
    }
    return jpeg(await composeStoryImage(null, pins), 'public, max-age=0, s-maxage=600');
  }
  try {
    const photo = await photoUrl(url.searchParams.get('id') ?? '');
    if (photo) {
      const [picture, pins] = await Promise.all([
        fetchImage(photo),
        fetchImage(pinsUrl),
      ]);
      // The link carries the photo's version (v=…), so a new photo gets a new address.
      return jpeg(await composeEventImage(picture, pins), 'public, max-age=86400, s-maxage=2592000');
    }
  } catch {
    // the photo is gone or can't be read: SYNC's own picture below
  }
  return jpeg(await fetchImage(new URL('/og-image.jpg', url.origin).toString()), 'public, max-age=0, s-maxage=600');
}
