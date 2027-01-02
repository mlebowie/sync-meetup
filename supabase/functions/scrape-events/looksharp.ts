/**
 * LOOK.Sharp's own events page (look-sharp.net/events). Each event is a shop
 * product whose page carries its ticket options as data: one option per date
 * ("Tuesday, 5 January | 10:00 - 12:00"), with price and stock. Events with a
 * single date write it in the description instead. Read directly, without
 * Firecrawl or AI, and only from the normal pages (robots.txt allows those, but
 * not the site's ?format=json feed).
 */
export const LOOK_SHARP_EVENTS = 'https://www.look-sharp.net/events';
const SITE = 'https://www.look-sharp.net';

export interface LookSharpEvent {
  title: string;
  description: string;
  url: string;
  /** Porto calendar day, yyyy-mm-dd. */
  iso_date: string;
  date_text: string;
  /** "10:00–12:00", "19:00", or "" when the page gives no time. */
  time: string;
  end_time?: string;
  price?: string;
  image_url?: string;
  sold_out: boolean;
}

/** One pass only, so "&amp;amp;" stays the "&amp;" the page's HTML holds. */
const decodeAttr = (s: string) =>
  s.replace(/&(quot|amp|lt|gt|#39|#x27|nbsp);/g, (_, e: string) =>
    ({ quot: '"', amp: '&', lt: '<', gt: '>', '#39': "'", '#x27': "'", nbsp: ' ' })[e]!);

const plainText = (html: string) =>
  decodeAttr(html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|h\d)>\s*/gi, '\n').replace(/<[^>]+>/g, ''))
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n\n')
    .trim();

/** Links to the event pages, in the order the events page shows them. */
export function lookSharpLinks(html: string): string[] {
  return [...new Set([...html.matchAll(/\/events\/p\/[a-z0-9-]+/g)].map((m) => `${SITE}${m[0]}`))];
}

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];
const DATE_RE = new RegExp(`\\b(${DAYS.join('|')}),?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(${MONTHS.join('|')})\\b`, 'gi');

/** Dates never show a year: take the one, around today, where the weekday fits. */
function isoDate(weekday: string, day: number, month: string, today: string): string | null {
  const thisYear = Number(today.slice(0, 4));
  const fits = [thisYear - 1, thisYear, thisYear + 1]
    .map((y) => new Date(Date.UTC(y, MONTHS.indexOf(month.toLowerCase()), day)))
    .filter((d) => d.getUTCDate() === day && d.getUTCDay() === DAYS.indexOf(weekday.toLowerCase()))
    .map((d) => d.toISOString().slice(0, 10));
  return fits.find((d) => d >= today) ?? fits[fits.length - 1] ?? null;
}

const datesIn = (text: string, today: string) =>
  [...text.matchAll(DATE_RE)].flatMap((m) => {
    const iso = isoDate(m[1], Number(m[2]), m[3], today);
    return iso ? [{ iso, label: m[0] }] : [];
  });

const pad = (t: string) => t.padStart(5, '0');
const ranges = (text: string) =>
  [...text.matchAll(/\b(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})\b/g)].map((m) => ({ start: pad(m[1]), end: pad(m[2]) }));

/** The option's own time; the description fills in the end, or both when the option has none. */
function timesFor(option: string, description: string): { start?: string; end?: string } {
  const own = ranges(option)[0];
  if (own) return own;
  const written = ranges(description);
  const at = /\b(\d{1,2}:\d{2})\b/.exec(option)?.[1];
  if (at) return { start: pad(at), end: written.find((r) => r.start === pad(at))?.end };
  if (written.length) return written[0];
  const lone = /\b(\d{1,2}:\d{2})\b/.exec(description)?.[1];
  return lone ? { start: pad(lone) } : {};
}

const euros = (n: number) => `€${n.toFixed(2).replace(/\.00$/, '')}`;

interface Variant {
  attributes?: Record<string, string>;
  price?: { value?: string };
  salePrice?: { value?: string };
  onSale?: boolean;
  soldOut?: boolean;
}

/** Every upcoming date of one event page; [] when it gives none ("To be announced"). */
export function parseLookSharpEvent(html: string, url: string, today: string): LookSharpEvent[] {
  const context = [...html.matchAll(/data-context="([^"]*)"/g)]
    .map((m) => {
      try {
        return JSON.parse(decodeAttr(m[1]));
      } catch {
        return null;
      }
    })
    .find((c) => c?.product?.title);
  const product = context?.product;
  if (!product) return [];

  const description = plainText(String(product.description ?? ''));
  const variants: Variant[] = product.variants?.length ? product.variants : [{ price: product.price ?? product.fromPrice, soldOut: product.soldOut }];
  const fromText = datesIn(description, today).filter((d) => d.iso >= today)[0];

  const byDay = new Map<string, { label: string; option: string; variants: Variant[] }>();
  for (const v of variants) {
    const option = Object.values(v.attributes ?? {}).join(' ');
    const when = datesIn(option, today)[0] ?? fromText;
    if (!when || when.iso < today) continue;
    const entry = byDay.get(when.iso) ?? { label: when.label, option, variants: [] };
    entry.variants.push(v);
    byDay.set(when.iso, entry);
  }

  const image = /<meta property="og:image" content="([^"]+)"/.exec(html)?.[1];
  return [...byDay].map(([iso, e]) => {
    const { start, end } = timesFor(e.option, description);
    // Prices of what can still be bought; of everything once the date is full.
    const open = e.variants.filter((v) => !v.soldOut);
    const prices = (open.length ? open : e.variants)
      .map((v) => Number((v.onSale ? v.salePrice?.value : undefined) ?? v.price?.value ?? NaN))
      .filter((n) => Number.isFinite(n));
    const low = Math.min(...prices);
    return {
      title: decodeAttr(String(product.title)).trim(),
      description,
      url,
      iso_date: iso,
      date_text: e.label,
      time: start ? (end ? `${start}–${end}` : start) : '',
      end_time: end,
      price: !prices.length ? undefined : low === 0 ? 'Free' : Math.max(...prices) > low ? `From ${euros(low)}` : euros(low),
      image_url: image ? decodeAttr(image).replace(/^http:/, 'https:') : undefined,
      sold_out: open.length === 0,
    };
  });
}

/** LOOK.Sharp's own Meetup group: skipped, because its website is the source. */
export const isLookSharpMeetup = (url: string | null | undefined) => /meetup\.com\/looksharp\//i.test(url ?? '');
