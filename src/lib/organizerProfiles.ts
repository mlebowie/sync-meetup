import { supabase } from '@/integrations/supabase/client';

/** An organiser saved on SYNC, with the "About the host" text its events reuse. */
export interface OrganizerProfile {
  organizer_key: string;
  organizer_name: string;
  bio: string | null;
  /** The organiser's own description as the platform last showed it (Luma for now). */
  platform_bio: string | null;
  updated_at: string;
}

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
    .select('organizer_key, organizer_name, bio, platform_bio, updated_at')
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
