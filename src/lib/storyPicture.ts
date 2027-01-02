import { format, isSameDay } from 'date-fns';
import { Event } from '@/types/event';
import { startTime24, time24 } from '@/lib/startTime';

/**
 * The 1080×1920 picture behind "Share to story". The server draws the event's photo (api/event-image.ts,
 * format=story), because photos from other sites can't be exported from a canvas; the words are added here,
 * because the browser has SYNC's font.
 */
const WIDTH = 1080;
const HEIGHT = 1920;
const TEXT_TOP = 1208;
const TEXT_WIDTH = 920;
const TAGLINE = 'Find your people in Porto';
/** Between the pins and the photo, which the server places (STORY in api/event-image.ts). */
const TAGLINE_MIDDLE = 408;

type StoryEvent = Pick<Event, 'id' | 'title' | 'date' | 'endDate' | 'endsAt' | 'time' | 'location' | 'venueName' | 'imageUrl' | 'priceLabel'>;

/** "Tue 5 Jan · 10:00–12:00" and "LOOK.Sharp Cafe · €3". */
export function storyLines(event: StoryEvent): { when: string; where: string } {
  const { date, endDate, endsAt } = event;
  const day = endDate && !isSameDay(date, endDate)
    ? `${format(date, 'd MMM')} – ${format(endDate, 'd MMM')}`
    : format(date, 'EEE d MMM');
  const start = startTime24(event.time);
  // The end time only for an event that is over within the day, and only next to a real start time.
  const ends = endsAt && /^\d{2}:\d{2}$/.test(start) && endsAt > date && endsAt.getTime() - date.getTime() < 24 * 3600_000;
  const time = ends ? `${start}–${time24(endsAt)}` : start;
  const place = event.venueName || event.location?.split(',')[0]?.trim();
  return {
    when: [day, time].filter(Boolean).join(' · '),
    where: [place, event.priceLabel].filter(Boolean).join(' · '),
  };
}

type Measure = (text: string) => number;

/** `text` cut with "…" so it fits `width`. */
export function fitLine(text: string, width: number, measure: Measure): string {
  if (measure(text) <= width) return text;
  let cut = text;
  while (cut && measure(`${cut}…`) > width) cut = cut.slice(0, -1);
  return `${cut.replace(/[\s·,:–-]+$/, '')}…`;
}

function wrap(text: string, width: number, measure: Measure): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && measure(`${last} ${word}`) <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** The title on at most `max` lines of even length; what doesn't fit ends in "…". */
export function titleLines(text: string, width: number, max: number, measure: Measure): string[] {
  let lines = wrap(text, width, measure);
  if (lines.length > max) lines = [...lines.slice(0, max - 1), lines.slice(max - 1).join(' ')];
  else {
    // Narrower for as long as it takes no more lines, so a last word isn't left alone.
    for (let w = width - 20; w > width / 2; w -= 20) {
      const tighter = wrap(text, w, measure);
      if (tighter.length > lines.length || tighter.some(l => measure(l) > w)) break;
      lines = tighter;
    }
  }
  return lines.map(l => fitLine(l, width, measure));
}

/** A short fingerprint of the photo's address, so a new photo gets a new picture. */
function version(url: string): string {
  let hash = 5381;
  for (let i = 0; i < url.length; i++) hash = ((hash * 33) ^ url.charCodeAt(i)) >>> 0;
  return hash.toString(36);
}

export const storyBackgroundUrl = (event: Pick<Event, 'id' | 'imageUrl'>) =>
  `/api/event-image?format=story&id=${encodeURIComponent(event.id)}&v=${version(event.imageUrl ?? '')}`;

async function loadPicture(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

/** Draws the event's story picture. Rejects when the photo can't be loaded (no connection). */
export async function makeStoryPicture(event: StoryEvent): Promise<File> {
  const { when, where } = storyLines(event);
  const font = (weight: number, size: number) => `${weight} ${size}px Inter, system-ui, sans-serif`;
  const [background] = await Promise.all([
    loadPicture(storyBackgroundUrl(event)),
    // The fonts arrive as they are used: ask for these, and draw with the phone's own font if they don't come.
    Promise.all([document.fonts.load(font(300, 68), event.title), document.fonts.load(font(500, 40), TAGLINE + when + where)]).catch(() => undefined),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  ctx.drawImage(background, 0, 0, WIDTH, HEIGHT);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const measure: Measure = text => ctx.measureText(text).width;
  let top = TEXT_TOP;
  const write = (text: string, lineHeight: number) => {
    ctx.fillText(text, WIDTH / 2, top + lineHeight / 2);
    top += lineHeight;
  };

  ctx.fillStyle = '#FBF9F3';
  ctx.font = font(500, 42);
  ctx.fillText(TAGLINE, WIDTH / 2, TAGLINE_MIDDLE);
  ctx.font = font(300, 68);
  let size = 68;
  if (wrap(event.title, TEXT_WIDTH, measure).length > 2) {
    size = 54;
    ctx.font = font(300, size);
  }
  for (const line of titleLines(event.title, TEXT_WIDTH, size === 68 ? 2 : 3, measure)) write(line, Math.round(size * 1.24));
  top += 28;
  ctx.font = font(500, 40);
  for (const line of [when, where]) if (line) write(fitLine(line, TEXT_WIDTH, measure), 60);
  top += 28;
  // The link sticker goes here.
  ctx.fillStyle = '#E6DAD0';
  ctx.font = font(500, 36);
  write('sync-meetup.app', 96);

  const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', 0.9));
  if (!blob) throw new Error('no picture');
  return new File([blob], 'sync-event-story.jpg', { type: 'image/jpeg' });
}
