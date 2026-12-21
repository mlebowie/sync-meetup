import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select';
import { OrganizerProfile, loadOrganizerProfiles, organizerKey, saveNewOrganizer } from '@/lib/organizerProfiles';
import { endsAtIso, lisbonToIso } from '@/lib/lisbonTime';
import { privateEventLink } from '@/lib/privateEvents';
import EventFlagToggles from '@/components/EventFlagToggles';
import RepeatFields, { type RepeatValue } from '@/components/RepeatFields';
import { EVENT_CATEGORIES, isMarketTitle, MARKET_CATEGORY } from '@/lib/categories';
import { AlertTriangle, Loader2, Plus, Sparkles } from 'lucide-react';

/**
 * Organisers whose events are pasted in by hand. SYNC partners come first and
 * get the SYNC Partner badge by default; "Another organiser" does not, unless
 * the curator switches it on. Add new partners here.
 */
const PARTNERS: { value: string; label: string; source: 'expat-girls-porto' | 'partner'; partner: boolean }[] = [
  { value: 'expat-girls-porto', label: 'Expat Girls Porto', source: 'expat-girls-porto', partner: true },
  { value: 'workin-matosinhos', label: 'SYNC × Workin Matosinhos', source: 'partner', partner: true },
  { value: 'founders-running-club', label: 'Founders Running Club', source: 'partner', partner: true },
  { value: 'other', label: 'Another organiser…', source: 'partner', partner: false },
];

const CATEGORIES = EVENT_CATEGORIES;

interface Draft {
  title: string;
  description: string | null;
  date: string | null;
  start_time: string | null;
  end_time: string | null;
  /** Last day of an event over several days (a market from 5 to 8 Dec). */
  last_day?: string | null;
  venue_name: string | null;
  location: string | null;
  price_label: string | null;
  category: string;
  vibe: string;
  group_size: string;
  women_only: boolean;
  organizer_bio?: string | null;
  lgbtq_friendly?: boolean;
  pet_friendly?: boolean;
  good_first_event?: boolean;
  registration_url: string | null;
  image_url?: string | null;
  warnings: string[];
}

const slug = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

interface Props {
  /** Called with the new event's id and where it went (Waiting or Published). */
  onAdded: (id: string | null, status: 'pending' | 'approved') => void;
}

const AddPartnerEventDialog = ({ onAdded }: Props) => {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [partner, setPartner] = useState(PARTNERS[0].value);
  const [partnerName, setPartnerName] = useState('');
  const [pasted, setPasted] = useState('');
  const [link, setLink] = useState('');
  // Promoted only in the organiser's own channels (WhatsApp, Instagram): people
  // register on SYNC alone and the card shows no outside link.
  const [noLink, setNoLink] = useState(false);
  // Published, but only people with the SYNC link (shared by the organiser) can find it.
  const [unlisted, setUnlisted] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [repeat, setRepeat] = useState<RepeatValue>({ recurrence: 'one-off', until: '' });
  const [busy, setBusy] = useState<'reading' | 'saving' | null>(null);

  // Organisers already on SYNC, offered under the partners (saved when an event is published or added here).
  const [saved, setSaved] = useState<OrganizerProfile[]>([]);
  useEffect(() => {
    if (!open) return;
    const partnerKeys = new Set(PARTNERS.map((p) => organizerKey(p.label)));
    loadOrganizerProfiles().then((list) => setSaved((list ?? []).filter((o) => !partnerKeys.has(o.organizer_key))));
  }, [open]);
  const savedPick = partner.startsWith('saved:') ? saved.find((o) => `saved:${o.organizer_key}` === partner) ?? null : null;
  const chosen = savedPick
    ? { value: partner, label: savedPick.organizer_name, source: 'partner' as const, partner: false }
    : PARTNERS.find((p) => p.value === partner) ?? PARTNERS[0];
  const isOther = chosen.value === 'other';
  const organizer = isOther ? partnerName.trim() : chosen.label;
  // A typed name that is already saved counts as that organiser (no duplicate, and its bio is reused).
  const profile = savedPick ?? saved.find((o) => o.organizer_key === organizerKey(organizer)) ?? null;
  const [featured, setFeatured] = useState(false);
  // Only SYNC partners get the SYNC Partner badge; set from the organiser chosen.
  const [isPartner, setIsPartner] = useState(chosen.partner);
  useEffect(() => setIsPartner(chosen.partner), [chosen.partner]);
  const [imageUrl, setImageUrl] = useState('');

  const reset = () => {
    setPasted('');
    setLink('');
    setNoLink(false);
    setUnlisted(false);
    setDraft(null);
    setBusy(null);
    setFeatured(false);
    setImageUrl('');
    setRepeat({ recurrence: 'one-off', until: '' });
  };

  const read = async () => {
    setBusy('reading');
    const { data, error } = await supabase.functions.invoke('parse-event', {
      body: { text: pasted, url: link.trim() || undefined, organizer: organizer || undefined },
    });
    setBusy(null);
    if (error || !data?.draft) {
      let message = error?.message ?? 'No draft came back';
      try {
        const ctx = (error as { context?: Response })?.context;
        if (ctx) message = (await ctx.json())?.error ?? message;
      } catch {
        // keep the generic message
      }
      toast({ title: 'Could not read the event', description: message });
      return;
    }
    const parsed = data.draft as Draft;
    const next: Draft = {
      ...parsed,
      // Expat Girls events are for women unless the curator switches it off.
      women_only: !!parsed.women_only || chosen.source === 'expat-girls-porto',
      lgbtq_friendly: !!parsed.lgbtq_friendly,
      pet_friendly: !!parsed.pet_friendly,
    };
    // The organiser's saved About the host text, unless the pasted text has its own.
    if (!next.organizer_bio?.trim() && profile?.bio) next.organizer_bio = profile.bio;
    setDraft(next);
    if (next.image_url && !imageUrl.trim()) setImageUrl(next.image_url);
  };

  const save = async (status: 'pending' | 'approved') => {
    if (!draft) return;
    const url = (draft.registration_url ?? link).trim();
    if (!draft.title.trim() || !draft.date || !draft.start_time) {
      toast({ title: 'Title, date and start time are needed' });
      return;
    }
    if (!noLink && !/^https?:\/\//.test(url)) {
      toast({ title: 'Add the registration link', description: 'It becomes the button people tap to sign up.' });
      return;
    }
    if (isOther && !organizer) {
      toast({ title: 'Name the organiser', description: 'It is shown as the organiser on the event.' });
      return;
    }

    if (draft.last_day && draft.last_day < draft.date) {
      toast({ title: 'The last day must be after the first day' });
      return;
    }

    const startsAt = lisbonToIso(draft.date, draft.start_time);
    // Waiting only holds events 24+ hours away (sooner ones are hidden every
    // hour), so an event starting sooner would vanish from the queue.
    if (status === 'pending' && new Date(startsAt).getTime() < Date.now() + 24 * 3600_000) {
      toast({
        title: 'Starts within 24 hours',
        description: 'Waiting only holds events at least 24 hours away. Check it and use Publish instead.',
      });
      return;
    }
    setBusy('saving');
    const sourceEventId = `${slug(organizer)}-${draft.date}-${draft.start_time.replace(':', '')}-${slug(draft.title)}`;
    const repeating = repeat.recurrence !== 'one-off';
    const seriesKey = `${chosen.source}:${sourceEventId}`;
    const { data: inserted, error } = await supabase.from('events').insert({
      source: chosen.source,
      source_event_id: sourceEventId,
      ...(repeating
        ? { recurrence: repeat.recurrence, repeat_until: repeat.until || null, series_key: seriesKey, generate_dates: true }
        : {}),
      // source_url is required by the table; an empty one means "no outside link".
      source_url: noLink ? '' : url,
      title: draft.title.trim(),
      description: draft.description,
      starts_at: startsAt,
      ends_at: endsAtIso(draft.date, draft.start_time, draft.end_time, draft.last_day),
      time_label: draft.end_time ? `${draft.start_time}–${draft.end_time}` : draft.start_time,
      venue_name: draft.venue_name,
      image_url: /^https?:\/\//.test(imageUrl.trim()) ? imageUrl.trim() : null,
      location: draft.location ?? 'Porto',
      organizer_name: organizer,
      organizer_bio: draft.organizer_bio?.trim() ? draft.organizer_bio.trim() : null,
      category: draft.category,
      price_label: draft.price_label,
      vibe: draft.vibe,
      group_size: draft.group_size,
      women_only: draft.women_only,
      lgbtq_friendly: !!draft.lgbtq_friendly,
      pet_friendly: !!draft.pet_friendly,
      ...(draft.good_first_event ? { good_first_event: true } : {}),
      tags: [
        ...(isPartner ? ['sync-partner'] : []),
        ...(featured && !unlisted ? ['featured'] : []),
        ...(noLink ? ['no-link'] : []),
        ...(unlisted ? ['unlisted'] : []),
      ],
      classified: true,
      review_status: status,
      reviewed_at: status === 'approved' ? new Date().toISOString() : null,
    }).select('id').maybeSingle();
    setBusy(null);

    if (error) {
      toast({
        title: 'Could not save',
        description: error.code === '23505' ? 'This event is already in SYNC.' : error.message,
      });
      return;
    }
    // A repeating event gets its upcoming dates now, with the same status.
    let added = 0;
    if (repeating) {
      const { data } = await supabase.rpc('extend_event_series', { _series_key: seriesKey });
      added = data ?? 0;
    }
    const moreDates = added ? `${added} upcoming date${added === 1 ? '' : 's'} added as well.` : '';
    if (unlisted && inserted?.id) {
      const url = privateEventLink(inserted.id);
      let copied = false;
      try {
        await navigator.clipboard.writeText(url);
        copied = true;
      } catch {
        // shown in the toast instead
      }
      toast({
        title: status === 'approved' ? 'Private event published' : 'Added to Waiting (private)',
        description: `${copied ? 'Link copied: ' : 'Share this link: '}${url}${moreDates ? ` ${moreDates}` : ''}`,
      });
    } else {
      toast({
        title: status === 'approved' ? 'Event published' : 'Added to Waiting',
        description: moreDates || undefined,
      });
    }
    // A new organiser joins the Organiser list for next time.
    if (isOther && !profile) {
      const saveError = await saveNewOrganizer(organizer, draft.organizer_bio ?? null);
      if (saveError) toast({ title: `${organizer} wasn't saved to the organiser list`, description: saveError.message });
    }
    reset();
    setOpen(false);
    onAdded(inserted?.id ?? null, status);
  };

  const field = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((d) => {
      if (!d) return d;
      const next = { ...d, [key]: value };
      // Markets are always Pop-up events.
      return isMarketTitle(next.title) ? { ...next, category: MARKET_CATEGORY } : next;
    });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Plus className="h-4 w-4 mr-1" /> Add event
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add an event</DialogTitle>
          <DialogDescription>
            Paste the details as the organiser shared them. SYNC drafts the listing; you check it before it goes in.
          </DialogDescription>
        </DialogHeader>

        {!draft ? (
          <div className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Organiser</Label>
                <Select value={partner} onValueChange={setPartner}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-80">
                    <SelectGroup>
                      <SelectLabel>SYNC partners</SelectLabel>
                      {PARTNERS.filter((p) => p.value !== 'other').map((p) => (
                        <SelectItem key={p.value} value={p.value}>
                          {p.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                    {saved.length > 0 && (
                      <>
                        <SelectSeparator />
                        <SelectGroup>
                          <SelectLabel>Organisers on SYNC</SelectLabel>
                          {saved.map((o) => (
                            <SelectItem key={o.organizer_key} value={`saved:${o.organizer_key}`}>
                              {o.organizer_name}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </>
                    )}
                    <SelectSeparator />
                    <SelectItem value="other">Another organiser…</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {isOther && (
                <div className="space-y-1.5">
                  <Label htmlFor="partner-name">Organiser name</Label>
                  <Input
                    id="partner-name"
                    value={partnerName}
                    onChange={(e) => setPartnerName(e.target.value)}
                    placeholder="e.g. Another Porto"
                  />
                </div>
              )}
            </div>
            <NoLinkSwitch id="no-link-start" checked={noLink} onChange={setNoLink} />
            {!noLink && (
              <div className="space-y-1.5">
                <Label htmlFor="reg-link">Registration link</Label>
                <Input
                  id="reg-link"
                  type="url"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  placeholder="https://…"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="pasted">Event details</Label>
              <Textarea
                id="pasted"
                rows={9}
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                placeholder="Paste the caption, message or email here. Any language is fine."
              />
            </div>
            <DialogFooter>
              <Button onClick={read} disabled={busy !== null || pasted.trim().length < 10}>
                {busy === 'reading' ? (
                  <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4 mr-1" />
                )}
                Read details
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            {draft.warnings.length > 0 && (
              <div className="rounded-lg bg-primary/10 px-4 py-3 text-sm space-y-1">
                {draft.warnings.map((w) => (
                  <p key={w} className="flex gap-2">
                    <AlertTriangle className="h-4 w-4 text-primary shrink-0 mt-0.5" /> {w}
                  </p>
                ))}
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Title</Label>
              <Input value={draft.title} onChange={(e) => field('title', e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{draft.last_day ? 'First day' : 'Date'}</Label>
                <Input type="date" value={draft.date ?? ''} onChange={(e) => field('date', e.target.value || null)} />
              </div>
              <div className="space-y-1.5">
                <Label>Last day (optional)</Label>
                <Input
                  type="date"
                  value={draft.last_day ?? ''}
                  min={draft.date ?? undefined}
                  onChange={(e) => field('last_day', e.target.value || null)}
                />
              </div>
            </div>
            {draft.last_day && (
              <p className="text-xs text-muted-foreground -mt-1">
                For an event open every day over these dates. Enter its daily hours below.
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{draft.last_day ? 'Opens each day' : 'Starts'}</Label>
                <Input
                  type="time"
                  value={draft.start_time ?? ''}
                  onChange={(e) => field('start_time', e.target.value || null)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{draft.last_day ? 'Closes each day' : 'Ends'}</Label>
                <Input
                  type="time"
                  value={draft.end_time ?? ''}
                  onChange={(e) => field('end_time', e.target.value || null)}
                />
              </div>
            </div>
            <RepeatFields value={repeat} onChange={setRepeat} date={draft.date ?? ''} />
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Venue</Label>
                <Input value={draft.venue_name ?? ''} onChange={(e) => field('venue_name', e.target.value || null)} />
              </div>
              <div className="space-y-1.5">
                <Label>Address</Label>
                <Input value={draft.location ?? ''} onChange={(e) => field('location', e.target.value || null)} />
              </div>
              <div className="space-y-1.5">
                <Label>Price</Label>
                <Input
                  value={draft.price_label ?? ''}
                  onChange={(e) => field('price_label', e.target.value || null)}
                  placeholder="Free"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select value={draft.category} onValueChange={(v) => field('category', v)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <NoLinkSwitch id="no-link" checked={noLink} onChange={setNoLink} />
            {!noLink && (
              <div className="space-y-1.5">
                <Label>Registration link</Label>
                <Input
                  type="url"
                  value={draft.registration_url ?? ''}
                  onChange={(e) => field('registration_url', e.target.value || null)}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="image-url">Cover image</Label>
              {/^https?:\/\//.test(imageUrl.trim()) && (
                <img
                  src={imageUrl.trim()}
                  alt="Cover preview"
                  className="h-32 w-full rounded-lg object-cover border border-border"
                  onError={(e) => (e.currentTarget.style.display = 'none')}
                  onLoad={(e) => (e.currentTarget.style.display = '')}
                />
              )}
              <Input
                id="image-url"
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="Found from the link automatically, or paste an image address"
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border px-4 py-3">
              <div>
                <Label htmlFor="sync-partner">SYNC partner</Label>
                <p className="text-xs text-muted-foreground">
                  Shows the SYNC Partner badge. Leave off for organisers who are not partners.
                </p>
              </div>
              <Switch id="sync-partner" checked={isPartner} onCheckedChange={setIsPartner} />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border px-4 py-3">
              <div>
                <Label htmlFor="unlisted">Private (link only)</Label>
                <p className="text-xs text-muted-foreground">
                  Published, but kept out of the feed, search and community partners. Share its link with the
                  organiser's group; the link is copied when you publish.
                </p>
              </div>
              <Switch id="unlisted" checked={unlisted} onCheckedChange={setUnlisted} />
            </div>
            {!unlisted && (
              <div className="flex items-center justify-between rounded-lg border border-border px-4 py-3">
                <div>
                  <Label htmlFor="featured">Feature on SYNC</Label>
                  <p className="text-xs text-muted-foreground">Pins it to the Featured spotlight at the top of the feed.</p>
                </div>
                <Switch id="featured" checked={featured} onCheckedChange={setFeatured} />
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Filters</Label>
              <EventFlagToggles
                value={{
                  women_only: draft.women_only,
                  lgbtq_friendly: !!draft.lgbtq_friendly,
                  pet_friendly: !!draft.pet_friendly,
                  good_first_event: !!draft.good_first_event,
                }}
                onChange={(flags) => setDraft((d) => (d ? { ...d, ...flags } : d))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Description</Label>
              <Textarea
                rows={4}
                value={draft.description ?? ''}
                onChange={(e) => field('description', e.target.value || null)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="host-bio">Host bio (optional)</Label>
              <Textarea
                id="host-bio"
                rows={3}
                maxLength={1500}
                value={draft.organizer_bio ?? ''}
                onChange={(e) => field('organizer_bio', e.target.value || null)}
                placeholder={`A few lines from ${organizer || 'the host'} about themselves. Shown as "About the host".`}
              />
            </div>
            <DialogFooter className="gap-2 sm:gap-2">
              <Button variant="ghost" onClick={() => setDraft(null)} disabled={busy !== null}>
                Back
              </Button>
              <Button variant="outline" onClick={() => save('pending')} disabled={busy !== null}>
                Add to Waiting
              </Button>
              <Button onClick={() => save('approved')} disabled={busy !== null}>
                {busy === 'saving' && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
                Publish now
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

const NoLinkSwitch = ({ id, checked, onChange }: { id: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <div className="flex items-center justify-between rounded-lg border border-border px-4 py-3">
    <div>
      <Label htmlFor={id}>No registration link</Label>
      <p className="text-xs text-muted-foreground">
        For events the organiser only shares on WhatsApp or Instagram. People register on SYNC and the card shows no
        outside link.
      </p>
    </div>
    <Switch id={id} checked={checked} onCheckedChange={onChange} />
  </div>
);

export default AddPartnerEventDialog;
