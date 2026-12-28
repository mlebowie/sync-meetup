import { supabase } from '@/integrations/supabase/client';
import { preparePicture } from '@/lib/profilePhoto';

/**
 * Photos and videos in one-to-one chats. Files live in the private "chat-media" bucket
 * (migration 20261228140000): only the two people in the chat can open them, through links that
 * expire. Photos are made smaller first, which also drops their location data.
 */

export const CHAT_MEDIA_BUCKET = 'chat-media';
/** Same limit as the bucket. About 25 seconds of phone video. */
export const MAX_MEDIA_MB = 25;
const MAX_BYTES = MAX_MEDIA_MB * 1024 * 1024;

const VIDEO_EXT: Record<string, string> = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };
export const MEDIA_ACCEPT = ['image/*', '.heic', '.heif', ...Object.keys(VIDEO_EXT)].join(',');

export interface PreparedMedia {
  type: 'image' | 'video';
  blob: Blob;
  contentType: string;
  ext: string;
  width?: number;
  height?: number;
  /** Shows the file on this device before (and while) it is sent. */
  previewUrl: string;
}

/** Why a file can't be sent, or null when it can. */
export const mediaProblem = (file: Pick<File, 'type' | 'size' | 'name'>): string | null => {
  const isImage = file.type.startsWith('image/') || /\.hei[cf]$/i.test(file.name);
  if (!isImage && !VIDEO_EXT[file.type]) return 'Choose a photo, or an MP4, MOV or WebM video.';
  if (!isImage && file.size > MAX_BYTES) return `Videos can be up to ${MAX_MEDIA_MB}MB, about 25 seconds from a phone.`;
  return null;
};

/** Width and height, or nothing if the browser can't say within 3 seconds (it can still be sent). */
const measure = (url: string, type: 'image' | 'video'): Promise<{ width?: number; height?: number }> =>
  new Promise(resolve => {
    const done = (width = 0, height = 0) => resolve(width && height ? { width, height } : {});
    setTimeout(done, 3000);
    if (type === 'image') {
      const img = new Image();
      img.onload = () => done(img.naturalWidth, img.naturalHeight);
      img.onerror = () => done();
      img.src = url;
    } else {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.onloadedmetadata = () => done(video.videoWidth, video.videoHeight);
      video.onerror = () => done();
      video.src = url;
    }
  });

/** Gets a picked file ready to send. Throws an Error whose message can be shown. */
export const prepareMedia = async (file: File): Promise<PreparedMedia> => {
  const problem = mediaProblem(file);
  if (problem) throw new Error(problem);
  const videoExt = VIDEO_EXT[file.type];
  const type = videoExt ? 'video' : 'image';
  const blob = videoExt ? file : await preparePicture(file, 1600, 'image/jpeg');
  const previewUrl = URL.createObjectURL(blob);
  return {
    type,
    blob,
    contentType: videoExt ? file.type : 'image/jpeg',
    ext: videoExt ?? 'jpg',
    previewUrl,
    ...(await measure(previewUrl, type)),
  };
};

/** Uploads into the chat's own folder. Returns the path to save on the message. */
export const uploadMedia = async (roomId: string, media: PreparedMedia): Promise<string> => {
  const path = `${roomId}/${crypto.randomUUID()}.${media.ext}`;
  const { error } = await supabase.storage
    .from(CHAT_MEDIA_BUCKET)
    .upload(path, media.blob, { contentType: media.contentType, cacheControl: '3600' });
  if (error) throw error;
  return path;
};

const LINK_SECONDS = 3600;
const links = new Map<string, { url: Promise<string | null>; until: number }>();

/** A private link to a chat file, reused until shortly before it expires. */
export const mediaLink = (path: string, fresh = false): Promise<string | null> => {
  const known = links.get(path);
  if (known && !fresh && known.until > Date.now()) return known.url;
  const url = supabase.storage
    .from(CHAT_MEDIA_BUCKET)
    .createSignedUrl(path, LINK_SECONDS)
    .then(({ data }) => {
      if (!data?.signedUrl) links.delete(path);
      return data?.signedUrl ?? null;
    });
  links.set(path, { url, until: Date.now() + (LINK_SECONDS - 300) * 1000 });
  return url;
};
