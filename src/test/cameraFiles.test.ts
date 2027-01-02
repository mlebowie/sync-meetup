import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prepareProfilePhoto, UnreadablePhotoError } from '@/lib/profilePhoto';

const heicTo = vi.hoisted(() => vi.fn());
vi.mock('heic-to', () => ({ heicTo }));

const HEIC_START = '\0\0\0\x24ftypheic';
const file = (content: string, name: string, type = '') => new File([content], name, { type });
let browserReads = false;
const draw = vi.fn();

describe('photos straight from a camera', () => {
  beforeEach(() => {
    vi.stubGlobal('Image', class {
      width = 4032; height = 3024; onload = () => {}; onerror = () => {};
      set src(_: string) { setTimeout(() => (browserReads ? this.onload() : this.onerror())); }
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: draw } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,ok');
    heicTo.mockReset().mockResolvedValue({ width: 8064, height: 6048, close: vi.fn() });
    draw.mockClear();
    browserReads = false;
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it.each([
    ['an iPhone photo', file(HEIC_START, 'IMG_1.HEIC', 'image/heic')],
    ['one with no type', file(HEIC_START, 'IMG_1.heic')],
    ['one saved as .jpg', file(HEIC_START, 'IMG_1.jpg', 'image/jpeg')],
  ])('converts %s when the browser cannot show it', async (_, photo) => {
    await expect(prepareProfilePhoto(photo, 1200)).resolves.toMatch(/^data:image\/jpeg/);
    expect(heicTo).toHaveBeenCalledTimes(1);
    expect(draw).toHaveBeenCalledWith(expect.anything(), 0, 0, 1200, 900);
  });

  it('leaves it to the browser when it can show the photo', async () => {
    browserReads = true;
    await prepareProfilePhoto(file(HEIC_START, 'IMG_1.HEIC', 'image/heic'), 1200);
    expect(heicTo).not.toHaveBeenCalled();
  });

  it('says so when a file is not a readable photo', async () => {
    await expect(prepareProfilePhoto(file('not a photo at all', 'x.jpg', 'image/jpeg'))).rejects.toBeInstanceOf(UnreadablePhotoError);
    heicTo.mockRejectedValue(new Error('broken'));
    await expect(prepareProfilePhoto(file(HEIC_START, 'IMG_1.HEIC'))).rejects.toBeInstanceOf(UnreadablePhotoError);
  });
});
