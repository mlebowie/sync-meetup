import { supabase } from '@/integrations/supabase/client';
import { preparePicture } from '@/lib/profilePhoto';

/** An organiser saved on SYNC, with the "About the host" text its events reuse. */
export interface OrganizerProfile {
  organizer_key: string;
  organizer_name: string;
  bio: string | null;
  /** The organiser's own description as the platform last showed it (Luma for now). */
  platform_bio: string | null;
  updated_at: string;
  /** Shown on a partner's host card on the home page; missing until the organiser pictures migration has run. */
  logo_url?: string | null;
  photo_url?: string | null;
  /** Undefined until the organiser links migration has run. */
  website_url?: string | null;
  instagram?: string | null;
}

export type OrganizerPicture = 'logo' | 'photo';

/** Same matching as the database's match_key(): case, accents and punctuation don't count. */
export const organizerKey = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const table = () => supabase.from('organizer_profiles' as never);

/** Every saved organiser, A to Z; null when the table isn't there yet (migration not run). */
export const loadOrganizerProfiles = async (): Promise<OrganizerProfile[] | null> => {
  const { data, error } = await table()
    .select('*')
    .order('organizer_name', { ascending: true });
  if (error) return null;
  return (data ?? []) as unknown as OrganizerProfile[];
};

/** Saves an organiser typed into Add event, keeping any profile that already exists. */
export const saveNewOrganizer = async (name: string, bio: string | null) => {
  // organizer_key is filled in by the database from the name.
  const { error } = await table().insert({ organizer_key: '', organizer_name: name.trim(), bio: bio?.trim() || null } as never);
  // 23505: already saved. 42P01: table missing before the migration. Neither stops the event.
  if (error && error.code !== '23505' && error.code !== '42P01') return error;
  return null;
};

export const saveOrganizerBio = async (key: string, bio: string | null) => {
  const { error } = await table()
    .update({ bio: bio?.trim() || null } as never)
    .eq('organizer_key', key);
  return error;
};

/** Each organiser's picture by organizerKey, for events; empty until the migration has run. */
export const loadOrganizerAvatars = async (): Promise<Map<string, string>> => {
  const { data, error } = await supabase.rpc('organizer_avatars');
  if (error) return new Map();
  return new Map((data ?? []).map(o => [organizerKey(o.name), o.avatar_url]));
};

export interface OrganizerLinks {
  website?: string;
  instagram?: string;
}

/** Each organiser's website and Instagram by organizerKey; empty until the migration has run. */
export const loadOrganizerLinks = async (): Promise<Map<string, OrganizerLinks>> => {
  const { data, error } = await supabase.rpc('organizer_links');
  if (error) return new Map();
  return new Map(
    (data ?? []).map(o => [
      organizerKey(o.name),
      { website: o.website_url ?? undefined, instagram: o.instagram ?? undefined },
    ]),
  );
};

export const saveOrganizerLinks = async (key: string, patch: Pick<OrganizerProfile, 'website_url' | 'instagram'>) => {
  const { error } = await table().update(patch as never).eq('organizer_key', key);
  return error;
};

const BUCKET = 'event-images';
const FOLDER = 'organisers';

/** The file behind a picture we uploaded; null for anything else, so nothing else can be deleted. */
export const organizerPicturePath = (url: string | null | undefined): string | null => {
  const path = url?.split(`/object/public/${BUCKET}/`)[1];
  return path?.startsWith(`${FOLDER}/`) ? decodeURIComponent(path) : null;
};

/** Saves (or with no file, removes) an organiser's logo or photo. The file it replaces is deleted. */
export const saveOrganizerPicture = async (
  name: string,
  kind: OrganizerPicture,
  file: File | null,
  profile?: OrganizerProfile,
) => {
  const key = organizerKey(name);
  const column = kind === 'logo' ? 'logo_url' : 'photo_url';
  const storage = supabase.storage.from(BUCKET);

  let path: string | null = null;
  if (file) {
    const type = kind === 'logo' ? 'image/png' : 'image/jpeg';
    const blob = await preparePicture(file, kind === 'logo' ? 600 : 1600, type);
    path = `${FOLDER}/${key.replace(/ /g, '-')}/${kind}-${Date.now()}.${kind === 'logo' ? 'png' : 'jpg'}`;
    const { error } = await storage.upload(path, blob, { contentType: type });
    if (error) throw error;
  }

  if (!profile) {
    const error = await saveNewOrganizer(name, null);
    if (error) throw new Error(error.message);
  }
  const { data, error } = await table()
    .update({ [column]: path && storage.getPublicUrl(path).data.publicUrl } as never)
    .eq('organizer_key', key)
    .select('organizer_key');
  if (error || !data?.length) {
    if (path) await storage.remove([path]);
    throw new Error(error?.message ?? 'Their profile could not be found.');
  }

  const old = organizerPicturePath(kind === 'logo' ? profile?.logo_url : profile?.photo_url);
  if (old) await storage.remove([old]);
};
