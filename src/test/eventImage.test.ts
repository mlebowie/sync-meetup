import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { composeEventImage, composeStoryImage } from '../../api/event-image';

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

describe('story background', () => {
  it.each([[1600, 900], [800, 800], [600, 1100]])('shows a %i×%i photo as a square, with the pins above and room for the words below', async (w, h) => {
    const out = await composeStoryImage(await photo(w, h), pins);
    const { width, height, format } = await sharp(out).metadata();
    expect([width, height, format]).toEqual([1080, 1920, 'jpeg']);
    const { data, info } = await sharp(out).raw().toBuffer({ resolveWithObject: true });
    const at = (x: number, y: number) => [...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3)];
    // the photo, untinted, fills the 680px square and nothing beyond it
    for (const [x, y] of [[540, 812], [215, 812], [865, 812], [540, 487], [540, 1137]]) expect(at(x, y)[2]).toBeGreaterThan(190);
    for (const [x, y] of [[185, 812], [895, 812], [540, 1167]]) expect(at(x, y)[2]).toBeLessThan(130);
    expect(at(540, 1400)[2]).toBeLessThan(100); // the dark background, where the title goes
    const pinsRow = Array.from({ length: 200 }, (_, i) => at(440 + i, 300));
    expect(pinsRow.some(([r, g]) => r > 130 && g < 80)).toBe(true);
  });

  it('still makes a picture for an event without a photo', async () => {
    const { width, height } = await sharp(await composeStoryImage(null, pins)).metadata();
    expect([width, height]).toEqual([1080, 1920]);
  });
});
