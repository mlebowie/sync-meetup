import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { OrganizerProfile, organizerKey } from '@/lib/organizerProfiles';
import { cleanHandle, cleanWebsite } from '@/lib/partnerLinks';
import PartnerPictures from './PartnerPictures';

interface Partner {
  id: string;
  name: string;
  /** Undefined until the community partners migration has run. */
  show_on_home?: boolean;
  neighbourhood?: string | null;
  other_names?: string[];
  /** Undefined until the partner links migration has run. */
  website_url?: string | null;
  instagram?: string | null;
}

interface Props {
  profiles: OrganizerProfile[];
  /** Opens the partner's description, creating their profile first if they have none. */
  onAddDescription: (name: string) => void;
  /** A logo or photo was saved: load the profiles again. */
  onPictureSaved: () => void;
}

/** SYNC's partners: who has a pill on the home page, where they meet, and who still needs a description. */
export default function HomePartnersList({ profiles, onAddDescription, onPictureSaved }: Props) {
  const { toast } = useToast();
  const [partners, setPartners] = useState<Partner[]>([]);

  const load = useCallback(async () => {
    const { data } = await supabase.from('partner_organisers').select('*').order('name');
    setPartners((data ?? []) as Partner[]);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const save = async (id: string, patch: Pick<Partner, 'show_on_home' | 'neighbourhood' | 'website_url' | 'instagram'>) => {
    const { error } = await supabase.from('partner_organisers').update(patch).eq('id', id);
    if (error) toast({ title: 'Could not save', description: error.message });
    load();
  };

  /** Saves a link when its field is left; one that can't be read goes back to what it was. */
  const saveLink = (p: Partner, field: 'website_url' | 'instagram', input: HTMLInputElement) => {
    const saved = p[field] ?? null;
    const next = field === 'instagram' ? cleanHandle(input.value) : cleanWebsite(input.value);
    if (input.value.trim() && !next) {
      toast({
        title: field === 'instagram' ? "That doesn't look like an Instagram handle" : "That doesn't look like a website",
        description: field === 'instagram' ? 'Try something like healinghouse.pt or @healinghouse.pt.' : 'Try something like healinghouse.pt.',
      });
      input.value = saved ?? '';
      return;
    }
    input.value = next ?? '';
    if (next !== saved) save(p.id, { [field]: next });
  };

  if (!partners.some((p) => p.show_on_home !== undefined)) return null;

  const profileOf = (name: string) => profiles.find((o) => o.organizer_key === organizerKey(name));
  const hasBio = (name: string) => !!profileOf(name)?.bio?.trim();
  const needsBio = (p: Partner) => !!p.show_on_home && !hasBio(p.name);
  // Missing descriptions first, then the rest of the home page, then partners without a pill.
  const rank = (p: Partner) => (needsBio(p) ? 0 : p.show_on_home ? 1 : 2);
  const sorted = [...partners].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Community partners</h2>
        <p className="text-sm text-muted-foreground max-w-prose">
          Partners switched on always have a pill on the home page, even with nothing coming up. Their description,
          where they meet, links, logo and photo show when someone picks them. Check that everyone in a photo is happy to be shown.
        </p>
      </div>
      <ul className="divide-y rounded-xl border border-border bg-card px-4">
        {sorted.map((p) => (
          <li key={p.id} className="py-3 flex flex-wrap items-center gap-3">
            <span className="font-medium text-sm text-foreground mr-auto">
              {p.name}
              {!!p.other_names?.length && (
                <span className="block text-xs font-normal text-muted-foreground">Also {p.other_names.join(', ')}</span>
              )}
            </span>
            {needsBio(p) && (
              <>
                <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-900">
                  No organiser description
                </span>
                <Button size="sm" variant="outline" onClick={() => onAddDescription(p.name)}>
                  Add description
                </Button>
              </>
            )}
            {p.show_on_home && (
              <Input
                key={p.neighbourhood ?? ''}
                className="h-9 w-full sm:w-52"
                aria-label={`Where ${p.name} meets`}
                placeholder="Where (blank: from events)"
                maxLength={80}
                defaultValue={p.neighbourhood ?? ''}
                onBlur={(e) => {
                  const next = e.target.value.trim() || null;
                  if (next !== (p.neighbourhood ?? null)) save(p.id, { neighbourhood: next });
                }}
              />
            )}
            <Switch
              checked={!!p.show_on_home}
              aria-label={`Show ${p.name} on the home page`}
              onCheckedChange={(v) => save(p.id, { show_on_home: v })}
            />
            {p.show_on_home && p.website_url !== undefined && (
              <div className="flex w-full flex-col gap-2 sm:flex-row">
                <Input
                  key={`w-${p.website_url ?? ''}`}
                  className="h-9"
                  inputMode="url"
                  aria-label={`${p.name}'s website`}
                  placeholder="Website"
                  maxLength={300}
                  defaultValue={p.website_url ?? ''}
                  onBlur={(e) => saveLink(p, 'website_url', e.target)}
                />
                <Input
                  key={`i-${p.instagram ?? ''}`}
                  className="h-9"
                  autoCapitalize="none"
                  aria-label={`${p.name}'s Instagram handle`}
                  placeholder="Instagram handle"
                  maxLength={100}
                  defaultValue={p.instagram ?? ''}
                  onBlur={(e) => saveLink(p, 'instagram', e.target)}
                />
              </div>
            )}
            {p.show_on_home && <PartnerPictures name={p.name} profile={profileOf(p.name)} onSaved={onPictureSaved} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
