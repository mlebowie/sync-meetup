import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { composeEventImage } from '../../api/event-image';

const pins = readFileSync('public/icon-512.png');
const photo = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#3366cc' } }).png().toBuffer();

describe('event link preview picture', () => {
  it.each([[1600, 900], [800, 800], [600, 1100]])('turns a %i×%i photo into a small 1200×630 JPEG with the SYNC pins', async (w, h) => {
    const out = await composeEventImage(await photo(w, h), pins);
    const { width, height, format } = await sharp(out).metadata();
    expect([width, height, format]).toEqual([1200, 630, 'jpeg']);
    expect(out.length).toBeLessThan(300_000);
    const { data, info } = await sharp(out).raw().toBuffer({ resolveWithObject: true });
    const at = (x: number, y: number) => [...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3)];
    // Ruby pins in the middle, with the photo showing right around them (no background of their own).
    const middleRow = Array.from({ length: 300 }, (_, i) => at(450 + i, 230));
    expect(middleRow.some(([r, g, b]) => r > 130 && g < 80 && b < 90)).toBe(true);
    for (const x of [440, 760]) expect(at(x, 315)[2]).toBeGreaterThan(at(x, 315)[0] + 40);
    // The blue photo (#3366cc) under the half-strength wine tint: darker, still blue.
    const blue = at(600, 60)[2];
    expect(blue).toBeGreaterThan(95);
    expect(blue).toBeLessThan(130);
  });
});
