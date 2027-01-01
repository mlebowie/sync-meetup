import { describe, expect, it } from 'vitest';
import { looksHeic, photoProblem, prepareProfilePhoto, UnreadablePhotoError } from '@/lib/profilePhoto';

/** The first bytes of an HEIF-family file: its size, "ftyp", then the brands it follows. */
const head = (...brands: string[]) => {
  const text = `ftyp${brands[0]}\0\0\0\0${brands.slice(1).join('')}`;
  return new Uint8Array([0, 0, 0, text.length + 4, ...[...text].map(c => c.charCodeAt(0))]);
};

describe('camera photos', () => {
  it('knows HEIC by its content, whatever the phone calls it', () => {
    expect(looksHeic(head('heic', 'mif1', 'heic'))).toBe(true);
    expect(looksHeic(head('heix', 'mif1'))).toBe(true); // 10-bit
    expect(looksHeic(head('mif1', 'mif1', 'heic'))).toBe(true);
    expect(looksHeic(head('mif1', 'avif', 'mif1'))).toBe(false); // browsers open AVIF themselves
    expect(looksHeic(head('isom', 'mp42'))).toBe(false);
    expect(looksHeic(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(false);
  });

  it('says so when the browser handed over no picture, with a way out inside an app', async () => {
    const error = await prepareProfilePhoto(new File([], 'photo.jpg', { type: 'image/jpeg' })).catch(e => e);
    expect(error).toBeInstanceOf(UnreadablePhotoError);
    expect(error.reason).toBe('missing');
    expect(photoProblem(error, true).description).toMatch(/Open sync-meetup.app in Chrome or Safari/);
    expect(photoProblem(error, false).description).not.toMatch(/Chrome/);
  });
});
