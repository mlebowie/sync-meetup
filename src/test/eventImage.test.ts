import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { composeEventImage } from '../../api/event-image';

const wordmark = readFileSync('public/sync-wordmark-ruby.png');
const photo = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#3366cc' } }).png().toBuffer();

describe('event link preview picture', () => {
  it.each([[1600, 900], [800, 800], [600, 1100]])('turns a %i×%i photo into a small 1200×630 JPEG with the logo band', async (w, h) => {
    const out = await composeEventImage(await photo(w, h), wordmark);
    const { width, height, format } = await sharp(out).metadata();
    expect([width, height, format]).toEqual([1200, 630, 'jpeg']);
    expect(out.length).toBeLessThan(300_000);
    const { data, info } = await sharp(out).raw().toBuffer({ resolveWithObject: true });
    const at = (x: number, y: number) => [...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3)];
    const [r, g, b] = at(40, 600); // the pink band, left of the logo
    expect(Math.abs(r - 235) + Math.abs(g - 211) + Math.abs(b - 211)).toBeLessThan(12);
    expect(at(600, 200)[2]).toBeGreaterThan(150); // the photo itself, not darkened
  });
});
