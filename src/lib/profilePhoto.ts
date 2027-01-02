/**
 * Profile photos: every upload becomes a small JPEG (at most 600px), because the profile lives in
 * browser storage (about 5MB in all) and is saved with the account.
 *
 * iPhone photos are often HEIC, which most browsers (Chrome, Firefox, Edge) can't display. Those
 * are converted here, including HDR and 48MP photos; the converter loads only when an HEIC photo is picked.
 */

/** By name or type, or by how the file starts: some apps save an HEIC photo as .jpg, or with no name. */
const isHeic = async (file: File): Promise<boolean> => {
  if (/hei[cf]/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)) return true;
  const start = atob((await readAsDataUrl(file.slice(0, 12))).split(',')[1] ?? '');
  return /^ftyp(hei|hev|mif1|msf1)/.test(start.slice(4));
};

const readAsDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });

const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('unreadable'));
    img.src = src;
  });

/** Thrown when a photo can't be read in this browser, so the page can say so instead of saving it. */
export class UnreadablePhotoError extends Error {}

/** The picture drawn at most `maxSize` px on its longest side. Drawing it again also drops its location data. */
const drawPicture = async (file: File, maxSize: number): Promise<HTMLCanvasElement> => {
  let img: HTMLImageElement | ImageBitmap;
  try {
    img = await loadImage(await readAsDataUrl(file)); // Safari shows HEIC itself
  } catch {
    if (!(await isHeic(file))) throw new UnreadablePhotoError('This photo format cannot be read here.');
    try {
      const { heicTo } = await import('heic-to');
      img = await heicTo({ blob: file, type: 'bitmap' });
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
  if ('close' in img) img.close(); // a 48MP photo takes about 190MB until it is freed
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
