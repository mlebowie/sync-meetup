/**
 * Profile photos: every upload becomes a small JPEG (at most 600px), because the profile lives in
 * browser storage (about 5MB in all) and is saved with the account.
 *
 * Phone cameras (iPhone, Samsung and others) often save HEIC, which most browsers can't display. Those
 * are converted to JPEG here; the converter loads only when such a photo is picked.
 */
import { isInAppBrowser } from '@/lib/install';

/** HEIC by its content: Android and in-app browsers often pass a photo on without its real name or type. */
export const looksHeic = (head: Uint8Array): boolean => {
  const text = (from: number, to: number) => String.fromCharCode(...head.subarray(from, to));
  if (text(4, 8) !== 'ftyp') return false;
  const size = ((head[0] << 24) | (head[1] << 16) | (head[2] << 8) | head[3]) >>> 0;
  const brands = text(8, Math.min(size, head.length));
  return !/avif|avis/.test(brands) && /hei[cxms]|hev[cxms]|mif1|msf1/.test(brands);
};

const loadImage = (blob: Blob): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('unreadable'));
    };
    img.src = url;
  });

/**
 * Thrown when a photo can't be used: 'missing' when the browser handed over no picture at all
 * (some in-app browsers do this with the camera), 'format' when it can't be read here.
 */
export class UnreadablePhotoError extends Error {
  constructor(message: string, readonly reason: 'missing' | 'format' = 'format') {
    super(message);
  }
}

/** What to tell someone whose photo didn't work, and what to do about it. */
export const photoProblem = (error: unknown, inApp = isInAppBrowser()): { title: string; description: string } => {
  if (error instanceof UnreadablePhotoError && error.reason === 'missing') {
    return {
      title: "The photo didn't come through",
      description: inApp
        ? 'This app\'s browser may be blocking it. Open sync-meetup.app in Chrome or Safari and try again.'
        : 'Save it to your phone first, then choose it from your photos.',
    };
  }
  return { title: "That photo didn't open", description: 'Try another one, or upload a screenshot of it.' };
};

/** The picture drawn at most `maxSize` px on its longest side. Drawing it again also drops its location data. */
const drawPicture = async (file: File, maxSize: number): Promise<HTMLCanvasElement> => {
  let head: Uint8Array;
  try {
    head = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  } catch {
    throw new UnreadablePhotoError('This photo could not be read from the phone.', 'missing');
  }
  if (!head.length) throw new UnreadablePhotoError('This photo is empty.', 'missing');

  let img: HTMLImageElement;
  try {
    // Every browser opens JPEG, PNG and WebP; Safari opens HEIC too.
    img = await loadImage(file);
  } catch {
    if (!looksHeic(head)) throw new UnreadablePhotoError('This photo format cannot be read here.');
    try {
      const { heicTo } = await import('heic-to');
      img = await loadImage(await heicTo({ blob: file, type: 'image/jpeg', quality: 0.85 }));
    } catch {
      throw new UnreadablePhotoError('This photo format cannot be read here.');
    }
  }

  const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new UnreadablePhotoError('This photo could not be prepared.');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  URL.revokeObjectURL(img.src);
  return canvas;
};

export const prepareProfilePhoto = async (file: File, maxSize = 600): Promise<string> =>
  (await drawPicture(file, maxSize)).toDataURL('image/jpeg', 0.82);

/** A picture ready to upload: JPEG for photos, PNG for logos so a clear background stays clear. */
export const preparePicture = async (file: File, maxSize: number, type: 'image/jpeg' | 'image/png'): Promise<Blob> => {
  const canvas = await drawPicture(file, maxSize);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new UnreadablePhotoError('This picture could not be prepared.'))),
      type,
      0.85,
    ),
  );
};
