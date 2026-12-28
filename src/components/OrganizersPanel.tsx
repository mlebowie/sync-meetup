import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import {
  OrganizerProfile,
  loadOrganizerProfiles,
  organizerKey,
  saveNewOrganizer,
  saveOrganizerBio,
  saveOrganizerLinks,
} from '@/lib/organizerProfiles';
import HomePartnersList from './HomePartnersList';
import OrganizerLinkFields from './OrganizerLinkFields';
import PartnerPictures from './PartnerPictures';
import { supabase } from '@/integrations/supabase/client';

const BIO_MAX = 200;

const dayLabel = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Lisbon' });

/**
 * Organisers saved on SYNC and their "About the host" text. Saving it updates their upcoming events
 * (a database trigger), and each new event gets it, unless the platform shows a different description (the event is then flagged).
 */
export default function OrganizersPanel() {
  const { toast } = useToast();
  const [profiles, setProfiles] = useState<OrganizerProfile[] | null | undefined>(undefined);
  const [query, setQuery] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  /** Partners' links are edited in their own list above. */
  const [partnerKeys, setPartnerKeys] = useState<Set<string>>(new Set());

  useEffect(() => {
    loadOrganizerProfiles().then(setProfiles);
    supabase
      .from('partner_organisers')
      .select('name')
      .eq('show_on_home', true)
      .then(({ data }) => setPartnerKeys(new Set((data ?? []).map((p) => organizerKey(p.name)))));
  }, []);

  const shown = useMemo(() => {
    const q = organizerKey(query);
    const list = profiles ?? [];
    return q ? list.filter((p) => p.organizer_key.includes(q)) : list;
  }, [profiles, query]);
  const withoutBio = (profiles ?? []).filter((p) => !p.bio?.trim()).length;

  const save = async (p: OrganizerProfile) => {
    const bio = (drafts[p.organizer_key] ?? p.bio ?? '').trim();
    setBusy(p.organizer_key);
    const error = await saveOrganizerBio(p.organizer_key, bio || null);
    setBusy(null);
    if (error) {
      toast({ title: 'Could not save', description: error.message });
      return;
    }
    setProfiles((prev) =>
      prev?.map((x) => (x.organizer_key === p.organizer_key ? { ...x, bio: bio || null, updated_at: new Date().toISOString() } : x)),
    );
    setDrafts(({ [p.organizer_key]: _, ...rest }) => rest);
    toast({ title: `Saved for ${p.organizer_name}`, description: bio ? 'Their upcoming events now show this text.' : 'Events that already have a text keep it.' });
  };

  const addDescription = async (name: string) => {
    const key = organizerKey(name);
    if (!profiles?.some((p) => p.organizer_key === key)) {
      const error = await saveNewOrganizer(name, null);
      if (error) {
        toast({ title: 'Could not open their description', description: error.message });
        return;
      }
      setProfiles(await loadOrganizerProfiles());
    }
    setQuery(name);
    // Once the list has narrowed to them, put the cursor in their text box.
    setTimeout(() => {
      const box = document.getElementById(`bio-${key}`);
      box?.scrollIntoView({ block: 'center' });
      box?.focus({ preventScroll: true });
    }, 50);
  };

  if (profiles === undefined) return <p className="py-16 text-center text-sm text-muted-foreground">Loading organisers…</p>;
  if (profiles === null)
    return (
      <p className="py-16 text-center text-sm text-muted-foreground">
        Organiser profiles aren't set up yet: the organiser profiles migration hasn't been run in Supabase.
      </p>
    );

  const reload = async () => setProfiles(await loadOrganizerProfiles());

  const saveLinks = async (key: string, patch: Pick<OrganizerProfile, 'website_url' | 'instagram'>) => {
    const error = await saveOrganizerLinks(key, patch);
    if (error) toast({ title: 'Could not save', description: error.message });
    reload();
  };

  return (
    <div className="space-y-4">
      <HomePartnersList profiles={profiles} onAddDescription={addDescription} onPictureSaved={reload} />
      <h2 className="pt-4 text-lg font-semibold text-foreground">All organisers</h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground max-w-prose">
          {profiles.length} organisers on SYNC{withoutBio ? `, ${withoutBio} without an About the host text` : ''}. Saving
          a text updates the organiser's upcoming events, and each new event gets it, unless the platform shows a different description: then the event
          is flagged in Waiting for you to check. Their profile picture shows beside their name in the event details, and their links on their profile.
        </p>
        <Input
          className="w-full sm:w-64"
          placeholder="Search organisers"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {shown.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">No organiser matches that.</p>
      ) : (
        <ul className="space-y-3">
          {shown.map((p) => {
            const value = drafts[p.organizer_key] ?? p.bio ?? '';
            const changed = value.trim() !== (p.bio ?? '').trim();
            const platformDiffers =
              !!p.platform_bio && organizerKey(p.platform_bio) !== organizerKey(p.bio ?? '');
            return (
              <li key={p.organizer_key} className="rounded-xl border border-border bg-card p-4 space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold text-foreground">{p.organizer_name}</h3>
                  <span className="text-xs text-muted-foreground">Updated {dayLabel(p.updated_at)}</span>
                </div>
                <PartnerPictures name={p.organizer_name} profile={p} onSaved={reload} profileOnly />
                {p.website_url !== undefined && !partnerKeys.has(p.organizer_key) && (
                  <OrganizerLinkFields
                    name={p.organizer_name}
                    website_url={p.website_url}
                    instagram={p.instagram}
                    onSave={(patch) => saveLinks(p.organizer_key, patch)}
                  />
                )}
                <Textarea
                  id={`bio-${p.organizer_key}`}
                  aria-label={`About ${p.organizer_name}`}
                  value={value}
                  rows={2}
                  maxLength={1500}
                  placeholder={`About the host: 1–2 factual sentences about ${p.organizer_name}`}
                  aria-invalid={value.length > BIO_MAX || undefined}
                  onChange={(e) => setDrafts((d) => ({ ...d, [p.organizer_key]: e.target.value }))}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`text-[11px] ${value.length > BIO_MAX ? 'text-destructive' : 'text-muted-foreground'}`}>
                    {value.length}/{BIO_MAX}
                    {!value.trim() && ' · No About the host text yet'}
                  </span>
                  <Button size="sm" disabled={!changed || busy === p.organizer_key} onClick={() => save(p)}>
                    Save
                  </Button>
                </div>
                {platformDiffers && (
                  <details className="text-xs text-muted-foreground">
                    <summary className="cursor-pointer">Their description on the platform</summary>
                    <p className="mt-1 whitespace-pre-line">{p.platform_bio}</p>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
