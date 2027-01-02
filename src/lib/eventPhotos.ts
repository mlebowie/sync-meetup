import { supabase } from '@/integrations/supabase/client';
import type { EventPhoto } from '@/context/EventMediaContext';
import { toPerson } from '@/lib/connectionsDb';

/**
 * Photos shared with the people who went to an event. Files live in the private "event-photos"
 * bucket (migration 20270101150000): only members who confirmed they went, and the SYNC admin, can
 * open them, through links that expire.
 */

export const EVENT_PHOTOS_BUCKET = 'event-photos';
const LINK_SECONDS = 3600;
/** Load again before the links run out. */
export const PHOTO_LINKS_FRESH_MS = 50 * 60_000;

export const NOT_ALLOWED = 'Only people who confirmed they went can share photos, up to 10 each.';

/** The photos of these events that this member may see. Null when they couldn't be loaded. */
export async function loadEventPhotos(eventIds: string[], userId: string): Promise<EventPhoto[] | null> {
  if (!eventIds.length) return [];
  const { data, error } = await supabase.rpc('event_photos_for', { p_event_ids: eventIds });
  if (error || !data) return null;
  if (!data.length) return [];
  const { data: links, error: linkError } = await supabase.storage
    .from(EVENT_PHOTOS_BUCKET)
    .createSignedUrls(data.map(r => r.path), LINK_SECONDS);
  if (linkError || !links) return null;
  const urls = new Map(links.map(l => [l.path, l.signedUrl]));
  return data.flatMap(r => {
    const url = urls.get(r.path);
    if (!url) return [];
    const person = toPerson(r.user_id, r.first_name, r.avatar_url);
    return [{
      id: r.id,
      eventId: r.event_id,
      url,
      path: r.path,
      caption: r.caption ?? undefined,
      ownerId: r.user_id === userId ? 'me' : r.user_id,
      ownerName: r.user_id === userId ? 'you' : person.name,
      ownerAvatar: person.avatar,
      likes: r.likes,
      likedByMe: r.liked_by_me,
      createdAt: r.created_at,
      shared: true,
    }];
  });
}

/** Uploads a photo (a JPEG data URL, already made smaller) and shares it. Returns a problem to show, or null. */
export async function shareEventPhoto(eventId: string, userId: string, dataUrl: string, caption?: string): Promise<string | null> {
  const files = supabase.storage.from(EVENT_PHOTOS_BUCKET);
  const path = `${eventId}/${userId}/${crypto.randomUUID()}.jpg`;
  const blob = await (await fetch(dataUrl)).blob();
  const refused = (e: { message: string }) => (/row-level security/i.test(e.message) ? NOT_ALLOWED : 'Please try again in a moment.');
  const upload = await files.upload(path, blob, { contentType: 'image/jpeg', cacheControl: '3600' });
  if (upload.error) return refused(upload.error);
  const { error } = await supabase.from('event_photos').insert({ event_id: eventId, path, caption: caption?.trim().slice(0, 100) || null });
  if (!error) return null;
  await files.remove([path]); // not shared: don't leave the file behind
  return refused(error);
}

/** Takes a photo down for everyone, and deletes its file. */
export async function removeEventPhoto(photo: Pick<EventPhoto, 'id' | 'path'>): Promise<boolean> {
  const { data, error } = await supabase.from('event_photos').delete().eq('id', photo.id).select('id');
  if (error || !data?.length) return false;
  // If this fails, the hourly clean-up deletes the file; nobody else can open it meanwhile.
  if (photo.path) await supabase.storage.from(EVENT_PHOTOS_BUCKET).remove([photo.path]);
  return true;
}

export async function likeEventPhoto(photoId: string, userId: string, like: boolean): Promise<boolean> {
  const { error } = like
    ? await supabase.from('event_photo_likes').insert({ photo_id: photoId })
    : await supabase.from('event_photo_likes').delete().eq('photo_id', photoId).eq('user_id', userId);
  return !error || error.code === '23505';
}
