import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAdmin } from '@/hooks/useAdmin';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import RepeatFields, { type Repeat, type RepeatValue, describeRepeat } from '@/components/RepeatFields';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import AttendancePanel from '@/components/AttendancePanel';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import { EVENT_CATEGORIES, normalizeCategory, isMarketTitle, MARKET_CATEGORY } from '@/lib/categories';
import AddPartnerEventDialog from '@/components/AddPartnerEventDialog';
import { privateEventLink } from '@/lib/privateEvents';
import PartnerLinksDialog from '@/components/PartnerLinksDialog';
import RemoveEventDialog from '@/components/RemoveEventDialog';
import PartnerSubmissionsPanel from '@/components/PartnerSubmissionsPanel';
import EventSuggestionsPanel from '@/components/EventSuggestionsPanel';
import AdminPushPanel from '@/components/AdminPushPanel';
import OrganizersPanel from '@/components/OrganizersPanel';
import EventFlagToggles, { type EventFlags } from '@/components/EventFlagToggles';
import { isMultiDay, isoToLisbon, lisbonToIso, timeLabelFor } from '@/lib/lisbonTime';
import { sectionTag } from '@/lib/spotlight';
import { useHomeSections, type HomeSection } from '@/lib/homeSections';
import AddSectionDialog from '@/components/AddSectionDialog';
import AddressSuggest from '@/components/AddressSuggest';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Check, X, Pencil, ExternalLink, RotateCcw, Clock, Loader2, Star, ImagePlus, Link2, QrCode } from 'lucide-react';

type ReviewStatus = 'pending' | 'approved' | 'rejected';
/** The tabs: the three review states, plus partner submissions (pending, sent via /submit). */
type CurateTab = ReviewStatus | 'partners' | 'suggestions' | 'attendance' | 'notify' | 'organisers';
// Tabs with their own panel: the event list, source filter and Publish all don't apply.
const PANEL_TABS: CurateTab[] = ['partners', 'suggestions', 'attendance', 'notify', 'organisers'];

interface Row {
  id: string;
  /** Set when the automatic curator published the event. */
  auto_published_at?: string | null;
  source: string;
  source_url: string;
  /** Where people sign up, when it isn't the collected listing. The collector never changes it. */
  register_url?: string | null;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string | null;
  time_label: string | null;
  venue_name: string | null;
  location: string | null;
  /** Undefined until the column exists. */
  neighbourhood?: string | null;
  lat?: number | null;
  lng?: number | null;
  image_url: string | null;
  organizer_name: string | null;
  organizer_bio: string | null;
  category: string | null;
  price_label: string | null;
  vibe: string | null;
  group_size: string | null;
  review_status: ReviewStatus;
  tags: string[] | null;
  created_at: string;
  women_only: boolean | null;
  lgbtq_friendly: boolean | null;
  pet_friendly: boolean | null;
  good_first_event: boolean | null;
  recurrence: string | null;
  series_key: string | null;
  repeat_until: string | null;
  series_generated: boolean | null;
  generate_dates: boolean | null;
  review_note: string | null;
  /** The organiser's message to attendees, shown first in the group chat (undefined until the column exists). */
  host_message?: string | null;
}

interface Template {
  id: string;
  title: string;
  description: string;
  category: string | null;
  organizer_bio: string | null;
  image_url: string | null;
  women_only: boolean;
  lgbtq_friendly: boolean;
  pet_friendly: boolean;
  last_starts_at: string | null;
}

/** Same as the database's match_key(): lower case, letters and digits only. */
const matchKey = (text: string | null | undefined) =>
  (text ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const isWebLink = (text: string) => {
  try {
    return /^https?:$/.test(new URL(text).protocol);
  } catch {
    return false;
  }
};

/** What a card can't be published without: organiser, price, and where it is. */
const missingInfo = (r: { organizer_name: string | null; price_label: string | null; venue_name: string | null; location: string | null }) =>
  [
    !r.organizer_name?.trim() && 'organiser',
    !r.price_label?.trim() && 'price',
    !r.venue_name?.trim() && !r.location?.trim() && 'address',
  ].filter(Boolean) as string[];

const REPEAT_LABELS: Record<string, string> = { weekly: 'Weekly', biweekly: 'Every 2 weeks', monthly: 'Monthly' };

const FLAG_LABELS: { key: keyof EventFlags; label: string }[] = [
  { key: 'women_only', label: 'Women only' },
  { key: 'lgbtq_friendly', label: 'LGBTQ+ friendly' },
  { key: 'pet_friendly', label: 'Pet friendly' },
  { key: 'good_first_event', label: 'Good first event' },
];

const SOURCE_LABELS: Record<string, string> = {
  meetup: 'Meetup',
  eventbrite: 'Eventbrite',
  luma: 'Lu.ma',
  'agenda-porto': 'Agenda Porto',
  fisga: 'Fisga',
  'ma-to': 'ma.to',
  'look-sharp': 'LOOK.Sharp',
  'porto-coffee-week': 'Porto Coffee Week',
  'expat-girls-porto': 'Expat Girls Porto',
  partner: 'Added by hand',
};

const VIBE = ['chill', 'social', 'lively'];

const GROUP = ['small', 'medium', 'large'];

const dayLabel = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Lisbon',
  });

const CuratePage = () => {
  const { loading: authLoading, isAdmin, email } = useAdmin();
  const { toast } = useToast();
  const [tab, setTab] = useState<CurateTab>('pending');
  const [partnerWaiting, setPartnerWaiting] = useState<number | null>(null);
  const [newSuggestions, setNewSuggestions] = useState<number | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  // Events ticked for a bulk action. Cleared whenever the list reloads (for example on a new tab).
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const { sections: SPOTLIGHTS } = useHomeSections();
  const [sectionPick, setSectionPick] = useState<string>('');
  const [sectionDialog, setSectionDialog] = useState(false);
  const [editingSection, setEditingSection] = useState<HomeSection | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  // The event just added with Add event, highlighted once the list loads.
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<Row>>({});
  // Date and times are edited in Porto time, then converted on save.
  // lastDay is set only for an event over several days (a market from 5 to 8 Dec).
  const [when, setWhen] = useState({ date: '', lastDay: '', start: '', end: '' });
  const [repeat, setRepeat] = useState<RepeatValue>({ recurrence: 'one-off', until: '' });
  const [repeatTouched, setRepeatTouched] = useState(false);
  // Edit every upcoming date of a series, not just this one.
  const [applyAll, setApplyAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  // Descriptions published earlier for the organiser of the event being edited.
  const [templates, setTemplates] = useState<Template[]>([]);

  const load = useCallback(async () => {
    // Partner submissions load in their own panel.
    if (PANEL_TABS.includes(tab)) return;
    setLoading(true);
    setSelected(new Set());
    let query = supabase.from('events').select('*').eq('review_status', tab);
    // Partner submissions are reviewed in the Partner submissions tab, not here.
    if (tab === 'pending') query = query.is('submitted_by', null);
    // Waiting shows only events at least 24 hours away, so anything reviewed can
    // still be published in time. Published hides events that have passed.
    if (tab === 'pending') query = query.gte('starts_at', new Date(Date.now() + 24 * 3600_000).toISOString());
    // An event over several days stays in Published until its last day ends.
    if (tab === 'approved') {
      const now = new Date().toISOString();
      query = query.or(`starts_at.gte.${now},ends_at.gte.${now}`);
    }
    // Hidden shows the last two days onwards; older ones are only kept for their attendance.
    if (tab === 'rejected') query = query.gte('starts_at', new Date(Date.now() - 2 * 86400_000).toISOString());
    const { data, error } = await query.order('starts_at', { ascending: true }).limit(300);
    if (error) {
      toast({ title: 'Could not load events', description: error.message });
    }
    setRows((data ?? []) as unknown as Row[]);
    setLoading(false);
  }, [tab, toast]);

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  // Scroll to the event just added once it is in the list, then let it fade.
  useEffect(() => {
    if (!justAdded || !rows.some((r) => r.id === justAdded)) return;
    document.getElementById(`curate-${justAdded}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const t = setTimeout(() => setJustAdded(null), 6000);
    return () => clearTimeout(t);
  }, [justAdded, rows]);

  // How many partner submissions are waiting, for the tab label.
  useEffect(() => {
    if (!isAdmin) return;
    supabase
      .from('events')
      .select('id', { count: 'exact', head: true })
      .eq('review_status', 'pending')
      .not('submitted_by', 'is', null)
      .gte('starts_at', new Date().toISOString())
      .then(({ count }) => setPartnerWaiting(count ?? 0));
  }, [isAdmin]);

  // How many new event suggestions there are (before the table exists, the label just shows no number).
  useEffect(() => {
    if (!isAdmin) return;
    supabase
      .from('event_suggestions')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'new')
      .then(({ count, error }) => setNewSuggestions(error ? null : count ?? 0));
  }, [isAdmin]);

  const sources = useMemo(
    () => Array.from(new Set(rows.map((r) => r.source))).sort(),
    [rows],
  );
  const visible = useMemo(
    () =>
      sourceFilter === 'all'
        ? rows
        : sourceFilter === '__partners'
          ? rows.filter((r) => (r.tags ?? []).includes('sync-partner'))
          : sourceFilter === '__featured'
            ? rows.filter((r) => (r.tags ?? []).includes('featured'))
            : rows.filter((r) => r.source === sourceFilter),
    [rows, sourceFilter],
  );
  const partnerCount = useMemo(() => rows.filter((r) => (r.tags ?? []).includes('sync-partner')).length, [rows]);
  const featuredCount = useMemo(() => rows.filter((r) => (r.tags ?? []).includes('featured')).length, [rows]);

  const setStatus = async (ids: string[], status: ReviewStatus) => {
    setBusy(ids.length === 1 ? ids[0] : 'bulk');
    const { error } = await supabase
      .from('events')
      // Publishing or hiding settles any open review note.
      .update({ review_status: status, reviewed_at: new Date().toISOString(), review_note: null })
      .in('id', ids);
    setBusy(null);
    if (error) {
      toast({ title: 'Update failed', description: error.message });
      return false;
    }
    setRows((prev) => prev.filter((r) => !ids.includes(r.id)));
    toast({
      title:
        status === 'approved'
          ? `${ids.length} event${ids.length > 1 ? 's' : ''} published`
          : status === 'rejected'
            ? `${ids.length} event${ids.length > 1 ? 's' : ''} hidden`
            : 'Moved back to review',
    });
    return true;
  };

  // Bulk actions work on the ticked events that are still in view (the source filter can hide some).
  const selectedRows = useMemo(() => visible.filter((r) => selected.has(r.id)), [visible, selected]);
  const allInViewSelected = visible.length > 0 && selectedRows.length === visible.length;
  const toggleSelected = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const selectAllInView = (on: boolean) => setSelected(on ? new Set(visible.map((r) => r.id)) : new Set());
  const eventsLabel = (n: number) => `${n} event${n === 1 ? '' : 's'}`;

  const bulkStatus = async (status: ReviewStatus) => {
    if (await setStatus(selectedRows.map((r) => r.id), status)) setSelected(new Set());
  };

  /** Changes the tags of every ticked event; each event keeps its own other tags. */
  const bulkTags = async (change: (tags: string[]) => string[], done: string) => {
    const targets = selectedRows;
    setBusy('bulk');
    const results = await Promise.all(
      targets.map(async (r) => {
        const next = change(r.tags ?? []);
        const { error } = await supabase.from('events').update({ tags: next }).eq('id', r.id);
        return { id: r.id, next, error };
      }),
    );
    setBusy(null);
    const saved = new Map(results.filter((r) => !r.error).map((r) => [r.id, r.next]));
    setRows((prev) => prev.map((r) => (saved.has(r.id) ? { ...r, tags: saved.get(r.id)! } : r)));
    const failed = results.filter((r) => r.error);
    if (failed.length) {
      toast({ title: `${failed.length} of ${targets.length} not updated`, description: failed[0].error!.message });
      return;
    }
    toast({ title: done });
    setSelected(new Set());
  };

  const bulkFeature = (on: boolean) =>
    bulkTags(
      (tags) =>
        on
          ? tags.includes('unlisted') ? tags : Array.from(new Set([...tags, 'featured']))
          : tags.filter((t) => t !== 'featured'),
      on ? `${eventsLabel(selectedRows.length)} featured` : `${eventsLabel(selectedRows.length)} no longer featured`,
    );

  const bulkSection = (add: boolean) => {
    const spotlight = SPOTLIGHTS.find((s) => s.id === sectionPick) ?? SPOTLIGHTS[0];
    if (!spotlight) return;
    const tag = sectionTag(spotlight);
    return bulkTags(
      (tags) => (add ? Array.from(new Set([...tags, tag])) : tags.filter((t) => t !== tag)),
      add
        ? `${eventsLabel(selectedRows.length)} added to ${spotlight.headline}`
        : `${eventsLabel(selectedRows.length)} taken out of ${spotlight.headline}`,
    );
  };

  /** Same as Remove → Only this event, for every ticked event. */
  const bulkRemove = async () => {
    const targets = selectedRows;
    setConfirmRemove(false);
    setBusy('bulk');
    const results = await Promise.all(
      targets.map((r) =>
        supabase.rpc('remove_from_collection', { _event_id: r.id, _kind: 'event', _words: null, _reason: null }),
      ),
    );
    setBusy(null);
    const failed = results.filter((r) => r.error);
    if (failed.length) {
      toast({ title: `${failed.length} of ${targets.length} not removed`, description: failed[0].error!.message });
    } else {
      toast({ title: `${eventsLabel(targets.length)} removed from SYNC`, description: "The collector won't bring them back." });
    }
    load();
  };

  const copyPrivateLink = async (id: string) => {
    const url = privateEventLink(id);
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: 'Private link copied', description: url });
    } catch {
      toast({ title: 'Private link', description: url });
    }
  };

  const toggleFeatured = async (row: Row) => {
    const tags = row.tags ?? [];
    const on = !tags.includes('featured');
    const next = on
      ? Array.from(new Set([...tags, 'featured']))
      : tags.filter((t) => t !== 'featured');
    setBusy(row.id);
    const { error } = await supabase.from('events').update({ tags: next }).eq('id', row.id);
    setBusy(null);
    if (error) {
      toast({ title: 'Update failed', description: error.message });
      return;
    }
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, tags: next } : r)));
    toast({ title: on ? 'Featured on SYNC' : 'No longer featured' });
  };

  const uploadPhoto = async (row: Row, file: File) => {
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Choose an image file', description: 'JPG, PNG, WebP or GIF.' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: 'That photo is over 5 MB', description: 'Try a smaller or compressed version.' });
      return;
    }
    setBusy(row.id);
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
    const path = `${row.id}/${Date.now()}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from('event-images')
      .upload(path, file, { contentType: file.type, upsert: true });
    if (uploadError) {
      setBusy(null);
      toast({
        title: 'Could not upload the photo',
        description: /bucket/i.test(uploadError.message)
          ? 'The photo storage is not set up yet. Run the event images migration in Supabase first.'
          : uploadError.message,
      });
      return;
    }
    const imageUrl = supabase.storage.from('event-images').getPublicUrl(path).data.publicUrl;
    const { error } = await supabase.from('events').update({ image_url: imageUrl }).eq('id', row.id);
    setBusy(null);
    if (error) {
      toast({ title: 'Could not save the photo', description: error.message });
      return;
    }
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, image_url: imageUrl } : r)));
    toast({ title: 'Photo added' });
  };

  const photoFromLink = async (row: Row) => {
    setBusy(row.id);
    const { data, error } = await supabase.functions.invoke('parse-event', {
      body: { url: row.source_url, imageOnly: true },
    });
    const imageUrl: string | null = data?.image_url ?? null;
    if (error || !imageUrl) {
      setBusy(null);
      toast({
        title: 'No photo found on that page',
        description: error ? error.message : 'Try Add photo to upload one instead.',
      });
      return;
    }
    const { error: saveError } = await supabase.from('events').update({ image_url: imageUrl }).eq('id', row.id);
    setBusy(null);
    if (saveError) {
      toast({ title: 'Could not save the photo', description: saveError.message });
      return;
    }
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, image_url: imageUrl } : r)));
    toast({ title: 'Photo added from the event page' });
  };

  const startEdit = (row: Row) => {
    setEditing(row.id);
    setDraft({ ...row, category: normalizeCategory(row.category, row.title) });
    const start = isoToLisbon(row.starts_at);
    const end = row.ends_at ? isoToLisbon(row.ends_at) : null;
    setWhen({
      date: start.date,
      lastDay: end && isMultiDay(row.starts_at, row.ends_at) ? end.date : '',
      start: start.time,
      end: end ? end.time : '',
    });
    // Only repeats switched on in SYNC show here; a source's own "weekly" is a hint.
    setRepeat({
      recurrence: (row.generate_dates ? row.recurrence : 'one-off') as Repeat,
      until: row.repeat_until ?? '',
    });
    setRepeatTouched(false);
    setApplyAll(false);
    setTemplates([]);
    const organizerKey = matchKey(row.organizer_name);
    if (organizerKey) {
      supabase
        .from('event_templates')
        .select('id,title,description,category,organizer_bio,image_url,women_only,lgbtq_friendly,pet_friendly,last_starts_at')
        .eq('organizer_key', organizerKey)
        .order('updated_at', { ascending: false })
        .limit(8)
        .then(({ data }) => setTemplates((data ?? []) as Template[]));
    }
  };

  // Fills the form from a published description; nothing is saved until Save.
  const applyTemplate = (t: Template) => {
    setDraft((d) => ({
      ...d,
      description: t.description,
      category: t.category ? normalizeCategory(t.category, d.title ?? '') : d.category,
      organizer_bio: d.organizer_bio?.trim() ? d.organizer_bio : t.organizer_bio,
      image_url: d.image_url?.trim() ? d.image_url : t.image_url,
      women_only: !!d.women_only || t.women_only,
      lgbtq_friendly: !!d.lgbtq_friendly || t.lgbtq_friendly,
      pet_friendly: !!d.pet_friendly || t.pet_friendly,
    }));
    toast({ title: 'Description filled in', description: 'Check it, then Save.' });
  };

  const saveEdit = async (id: string) => {
    if (!when.date || !when.start) {
      toast({ title: 'Add a date and start time' });
      return;
    }
    const multiDay = !!when.lastDay && when.lastDay !== when.date;
    if (multiDay && when.lastDay < when.date) {
      toast({ title: 'The last day must be after the first day' });
      return;
    }
    const registerUrl = draft.register_url?.trim() || null;
    if (registerUrl && !isWebLink(registerUrl)) {
      toast({ title: 'Check the registration link', description: 'It must be a full link starting with https://' });
      return;
    }
    const startsAt = lisbonToIso(when.date, when.start);
    // Over several days, the event runs until closing time on its last day
    // (or the end of that day); the card shows the daily hours.
    // Otherwise an end time earlier than the start (e.g. 23:00–01:00) runs past midnight.
    let endsAt: string | null = multiDay
      ? lisbonToIso(when.lastDay, when.end || '23:59')
      : when.end
        ? lisbonToIso(when.date, when.end)
        : null;
    if (!multiDay && endsAt && endsAt <= startsAt) endsAt = new Date(new Date(endsAt).getTime() + 86_400_000).toISOString();
    setBusy(id);
    const patch = {
      starts_at: startsAt,
      ends_at: endsAt,
      time_label: timeLabelFor(when.start, when.end || null),
      women_only: !!draft.women_only,
      lgbtq_friendly: !!draft.lgbtq_friendly,
      pet_friendly: !!draft.pet_friendly,
      // Only sent once the column exists (it then loads with the row) or it's switched on.
      ...(draft.good_first_event !== undefined && draft.good_first_event !== null
        ? { good_first_event: !!draft.good_first_event }
        : {}),
      title: draft.title,
      description: draft.description,
      category: draft.category,
      vibe: draft.vibe,
      group_size: draft.group_size,
      image_url: draft.image_url?.trim() ? draft.image_url.trim() : null,
      organizer_bio: draft.organizer_bio?.trim() ? draft.organizer_bio.trim() : null,
      // Only sent once the column exists (it then loads with the row as null or text).
      ...(draft.host_message !== undefined ? { host_message: draft.host_message?.trim() || null } : {}),
      // Organiser, price and where it is: blank stays blank so the Missing badge shows.
      organizer_name: draft.organizer_name?.trim() || null,
      price_label: draft.price_label?.trim() || null,
      venue_name: draft.venue_name?.trim() || null,
      location: draft.location?.trim() || null,
      // Only sent once the column exists (it then loads with the row as null or text).
      ...(draft.neighbourhood !== undefined ? { neighbourhood: draft.neighbourhood?.trim() || null } : {}),
      // Coordinates are sent only when an address suggestion was picked in this edit.
      ...(typeof draft.lat === 'number' && typeof draft.lng === 'number' ? { lat: draft.lat, lng: draft.lng } : {}),
      tags: draft.tags ?? [],
      // Saving an edit means the curator has looked at it; the collector then
      // keeps these details instead of rewriting them from the listing.
      review_note: null,
      reviewed_at: new Date().toISOString(),
    };
    const row = rows.find((r) => r.id === id);
    // Sent only when changed, so "apply to later dates" never wipes their own links.
    const linkPatch = registerUrl !== (row?.register_url?.trim() || null) ? { register_url: registerUrl } : {};
    const wasRepeating = !!row?.generate_dates && row.recurrence !== 'one-off';
    const repeating = repeat.recurrence !== 'one-off';
    const seriesKey = row?.series_key || `series-${id}`;
    // Repeat settings are written only when the curator changed them, so editing
    // a scraped "weekly" event's title never starts generating dates.
    const repeatPatch = repeatTouched
      ? repeating
        ? { recurrence: repeat.recurrence, repeat_until: repeat.until || null, series_key: seriesKey, generate_dates: true }
        : wasRepeating
          ? { recurrence: 'one-off', repeat_until: null, generate_dates: false }
          : {}
      : {};

    const { error } = await supabase.from('events').update({ ...patch, ...linkPatch, ...repeatPatch }).eq('id', id);
    if (error) {
      setBusy(null);
      toast({ title: 'Could not save', description: error.message });
      return;
    }

    let note = '';
    try {
      // Stopping a series, or changing how often it repeats, replaces the dates
      // SYNC generated after this one.
      const frequencyChanged = wasRepeating && repeatTouched && (!repeating || repeat.recurrence !== row?.recurrence);
      if (frequencyChanged && row?.series_key) {
        const { data: removed } = await supabase.rpc('clear_upcoming_series_dates', {
          _series_key: row.series_key,
          _after: startsAt,
        });
        if (removed) note = `${removed} later date${removed === 1 ? '' : 's'} removed. `;
      }

      // Copy these changes to every later date of the series.
      if (applyAll && row?.series_key && !frequencyChanged) {
        const { data: later } = await supabase
          .from('events')
          .select('id, starts_at')
          .eq('series_key', row.series_key)
          .gt('starts_at', row.starts_at)
          .neq('review_status', 'rejected');
        for (const sib of later ?? []) {
          const day = isoToLisbon(sib.starts_at).date;
          const sibStart = lisbonToIso(day, when.start);
          let sibEnd: string | null = when.end ? lisbonToIso(day, when.end) : null;
          if (sibEnd && sibEnd <= sibStart) sibEnd = new Date(new Date(sibEnd).getTime() + 86_400_000).toISOString();
          // Each date of a series over several days lasts as long as this one.
          if (multiDay && endsAt) {
            sibEnd = new Date(new Date(sibStart).getTime() + (new Date(endsAt).getTime() - new Date(startsAt).getTime())).toISOString();
          }
          await supabase
            .from('events')
            // Tags (Waitlist, partner) stay per date.
            .update({ ...Object.fromEntries(Object.entries(patch).filter(([k]) => k !== 'tags')), ...linkPatch, ...repeatPatch, starts_at: sibStart, ends_at: sibEnd })
            .eq('id', sib.id);
        }
        if (later?.length) note += `${later.length} later date${later.length === 1 ? '' : 's'} updated. `;
      }

      if (repeating) {
        const { data: added } = await supabase.rpc('extend_event_series', { _series_key: seriesKey });
        if (added) note += `${added} upcoming date${added === 1 ? '' : 's'} added. `;
      }
    } catch (e) {
      note += `Series update incomplete: ${(e as Error).message}`;
    }

    setBusy(null);
    setEditing(null);
    toast({ title: 'Changes saved', description: note.trim() || undefined });
    // The series may have new or removed dates, so reload the list.
    await load();
  };

  if (authLoading) {
    return (
      <div className="min-h-screen grid place-items-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen grid place-items-center bg-background px-6">
        <div className="max-w-md text-center space-y-3">
          <h1 className="text-2xl font-light tracking-[0.015em] text-foreground">Curation is admin-only</h1>
          <p className="text-sm text-muted-foreground">
            {email
              ? `${email} doesn't have curation access yet.`
              : 'Sign in with the account that has curation access to review new events.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              onClick={() =>
                supabase.auth.signInWithOAuth({
                  provider: 'google',
                  options: { redirectTo: `${window.location.origin}/curate` },
                })
              }
            >
              {email ? 'Switch Google account' : 'Sign in with Google'}
            </Button>
            <Button asChild variant="outline">
              <Link to="/">Back to the feed</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const stale = visible.filter(
    (r) => Date.now() - new Date(r.created_at).getTime() > 24 * 3600_000,
  ).length;

  return (
    <div className="min-h-screen bg-background">
      <div className={`container px-4 md:px-6 py-8 ${tab === 'partners' ? 'max-w-[1400px]' : 'max-w-5xl'}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-light tracking-[0.015em] text-foreground">Curate events</h1>
            <p className="text-sm text-muted-foreground">
              New events collected each morning, and partner events you add, wait here until you publish them.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setEditingSection(null);
                setSectionDialog(true);
              }}
            >
              Add section
            </Button>
            <PartnerLinksDialog />
            <AddPartnerEventDialog
              onAdded={(id, status) => {
                // Show the new event where it went: its tab, no source filter,
                // scrolled into view and highlighted for a few seconds.
                setSourceFilter('all');
                setJustAdded(id);
                if (tab === status) load();
                else setTab(status);
              }}
            />
            <Button variant="outline" size="sm" asChild>
              <Link to="/">Back to the feed</Link>
            </Button>
          </div>
        </div>

        {tab === 'pending' && stale > 0 && (
          <div className="mt-4 flex items-center gap-2 rounded-lg bg-primary/10 px-4 py-3 text-sm text-foreground">
            <Clock className="h-4 w-4 text-primary" />
            {stale} event{stale > 1 ? 's have' : ' has'} been waiting more than a day.
          </div>
        )}

        <Tabs value={tab} onValueChange={(v) => { setSourceFilter('all'); setTab(v as CurateTab); }} className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList>
              <TabsTrigger value="pending">Waiting</TabsTrigger>
              <TabsTrigger value="partners">
                Partner submissions{partnerWaiting ? ` (${partnerWaiting})` : ''}
              </TabsTrigger>
              <TabsTrigger value="suggestions">
                Suggestions{newSuggestions ? ` (${newSuggestions})` : ''}
              </TabsTrigger>
              <TabsTrigger value="approved">Published</TabsTrigger>
              <TabsTrigger value="rejected">Hidden</TabsTrigger>
              <TabsTrigger value="organisers">Organisers</TabsTrigger>
              <TabsTrigger value="attendance">Attendance</TabsTrigger>
              <TabsTrigger value="notify">Notify</TabsTrigger>
            </TabsList>
            <div className={`flex items-center gap-2 ${PANEL_TABS.includes(tab) ? 'hidden' : ''}`}>
              {visible.length > 0 && (
                <label className="flex items-center gap-2 text-sm text-muted-foreground whitespace-nowrap">
                  <Checkbox
                    checked={allInViewSelected ? true : selectedRows.length > 0 ? 'indeterminate' : false}
                    onCheckedChange={(v) => selectAllInView(v === true)}
                  />
                  Select all in view
                </label>
              )}
              <Select value={sourceFilter} onValueChange={setSourceFilter}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="All sources" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All sources</SelectItem>
                  <SelectItem value="__partners">SYNC partners ({partnerCount})</SelectItem>
                  <SelectItem value="__featured">Featured ({featuredCount})</SelectItem>
                  {sources.map((s) => (
                    <SelectItem key={s} value={s}>
                      {SOURCE_LABELS[s] ?? s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {tab === 'pending' && visible.length > 0 && (
                <Button
                  size="sm"
                  disabled={busy === 'bulk'}
                  onClick={() => setStatus(visible.map((r) => r.id), 'approved')}
                >
                  Publish all ({visible.length})
                </Button>
              )}
            </div>
          </div>

          <TabsContent value="partners" className="mt-5">
            {tab === 'partners' && <PartnerSubmissionsPanel onCount={setPartnerWaiting} />}
          </TabsContent>

          <TabsContent value="suggestions" className="mt-5">
            {tab === 'suggestions' && <EventSuggestionsPanel onCount={setNewSuggestions} />}
          </TabsContent>

          <TabsContent value="organisers" className="mt-5">
            {tab === 'organisers' && <OrganizersPanel />}
          </TabsContent>

          <TabsContent value="attendance" className="mt-5">
            {tab === 'attendance' && <AttendancePanel />}
          </TabsContent>

          <TabsContent value="notify" className="mt-5">
            {tab === 'notify' && <AdminPushPanel />}
          </TabsContent>

          <TabsContent value={PANEL_TABS.includes(tab) ? '__none' : tab} className="mt-5 space-y-4">
            {tab === 'pending' && (
              <p className="text-xs text-muted-foreground">
                Events at least 24 hours away. Waiting events that start sooner are hidden automatically.
              </p>
            )}
            {loading ? (
              <div className="py-16 grid place-items-center">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : visible.length === 0 ? (
              <p className="py-16 text-center text-sm text-muted-foreground">
                {tab === 'pending'
                  ? 'Nothing waiting. You are all caught up.'
                  : 'No events here yet.'}
              </p>
            ) : (
              visible.map((row) => {
                const isEditing = editing === row.id;
                return (
                  <div
                    key={row.id}
                    id={`curate-${row.id}`}
                    className={`rounded-xl border bg-card overflow-hidden flex flex-col sm:flex-row transition-shadow ${
                      justAdded === row.id ? 'border-primary ring-2 ring-primary/40' : 'border-border'
                    }`}
                  >
                    {row.image_url && (
                      <img
                        src={row.image_url}
                        alt=""
                        className="h-40 sm:h-auto sm:w-44 object-cover shrink-0"
                        loading="lazy"
                      />
                    )}
                    <div className="p-4 flex-1 space-y-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Checkbox
                          checked={selected.has(row.id)}
                          onCheckedChange={() => toggleSelected(row.id)}
                          aria-label={`Select ${row.title}`}
                        />
                        <Badge variant="secondary">
                          {row.source === 'partner' && row.organizer_name
                            ? row.organizer_name
                            : SOURCE_LABELS[row.source] ?? row.source}
                        </Badge>
                        <span className="text-muted-foreground">
                          {dayLabel(row.starts_at)}
                          {row.ends_at
                            ? isMultiDay(row.starts_at, row.ends_at)
                              ? ` → ${dayLabel(row.ends_at)} (daily${row.time_label ? `, ${row.time_label}` : ''})`
                              : `–${isoToLisbon(row.ends_at).time}`
                            : ''}
                        </span>
                        {row.review_note && (
                          <Badge className="bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-100" title={row.review_note}>
                            Needs review: {row.review_note}
                          </Badge>
                        )}
                        {missingInfo(row).length > 0 && (
                          <Badge
                            className="bg-red-100 text-red-900 border-red-300 hover:bg-red-100"
                            title="Fill these in with Edit before publishing"
                          >
                            Missing: {missingInfo(row).join(', ')}
                          </Badge>
                        )}
                        {SPOTLIGHTS.filter((sp) => (row.tags ?? []).includes(sectionTag(sp))).map((sp) => (
                          <Badge key={sp.id} variant="outline">
                            In {sp.headline}
                          </Badge>
                        ))}
                        {(row.tags ?? []).includes('sold-out') && (
                          <Badge variant="outline">
                            {(row.tags ?? []).includes('platform-waitlist') ? 'Full · waitlist link' : 'Full'}
                          </Badge>
                        )}
                        {(row.tags ?? []).includes('sync-partner') && <Badge variant="outline">Partner</Badge>}
                        {(row.tags ?? []).includes('unlisted') && <Badge variant="outline">Private · link only</Badge>}
                        {row.auto_published_at && <Badge variant="outline">Published by curator</Badge>}
                        {row.generate_dates && row.recurrence && REPEAT_LABELS[row.recurrence] && (
                          <Badge variant="outline">↻ {REPEAT_LABELS[row.recurrence]}</Badge>
                        )}
                        {FLAG_LABELS.filter(({ key }) => row[key]).map(({ key, label }) => (
                          <Badge key={key} variant="outline">
                            {label}
                          </Badge>
                        ))}
                        {row.price_label && (
                          <span className="text-muted-foreground">· {row.price_label}</span>
                        )}
                      </div>

                      {isEditing ? (
                        <div className="space-y-3">
                          <Input
                            value={draft.title ?? ''}
                            onChange={(e) =>
                              setDraft((d) => ({
                                ...d,
                                title: e.target.value,
                                // One-day markets are always Pop-up events.
                                ...(isMarketTitle(e.target.value) && !when.lastDay ? { category: MARKET_CATEGORY } : {}),
                              }))
                            }
                            placeholder="Title"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <label className="space-y-1 text-xs text-muted-foreground">
                              {when.lastDay ? 'First day' : 'Date'}
                              <Input
                                type="date"
                                value={when.date}
                                onChange={(e) => setWhen((w) => ({ ...w, date: e.target.value }))}
                              />
                            </label>
                            <label className="space-y-1 text-xs text-muted-foreground">
                              Last day (optional, for events over several days)
                              <Input
                                type="date"
                                value={when.lastDay}
                                min={when.date || undefined}
                                onChange={(e) => setWhen((w) => ({ ...w, lastDay: e.target.value }))}
                              />
                            </label>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <label className="space-y-1 text-xs text-muted-foreground">
                              {when.lastDay ? 'Opens each day' : 'Starts'}
                              <Input
                                type="time"
                                value={when.start}
                                onChange={(e) => setWhen((w) => ({ ...w, start: e.target.value }))}
                              />
                            </label>
                            <label className="space-y-1 text-xs text-muted-foreground">
                              {when.lastDay ? 'Closes each day (optional)' : 'Ends (optional)'}
                              <Input
                                type="time"
                                value={when.end}
                                onChange={(e) => setWhen((w) => ({ ...w, end: e.target.value }))}
                              />
                            </label>
                          </div>
                          <div className="rounded-md border p-2 space-y-2">
                            <p className="text-xs font-medium">
                              Event details
                              {missingInfo(draft as Row).length > 0 && (
                                <span className="ml-2 font-normal text-destructive">
                                  Fill in the fields marked Missing
                                </span>
                              )}
                            </p>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                              {(
                                [
                                  ['organizer_name', 'Organiser', 'Who runs it, e.g. Porto Yoga Club', !draft.organizer_name?.trim()],
                                  ['price_label', 'Price', 'e.g. Free, €10, €5 paid at the door', !draft.price_label?.trim()],
                                  ['venue_name', 'Venue', 'e.g. Fisga Warehouse', !draft.venue_name?.trim() && !draft.location?.trim()],
                                  ['location', 'Address', 'Street and number, Porto', !draft.venue_name?.trim() && !draft.location?.trim()],
                                ] as const
                              ).map(([field, label, placeholder, missing]) => (
                                <label key={field} className="space-y-1 text-xs text-muted-foreground">
                                  <span>
                                    {label}
                                    {missing && <span className="ml-1 text-destructive font-medium">Missing</span>}
                                  </span>
                                  {field === 'location' ? (
                                    <AddressSuggest
                                      value={draft.location ?? ''}
                                      venue={draft.venue_name ?? ''}
                                      placeholder={placeholder}
                                      invalid={missing}
                                      // A typed address drops coordinates from an earlier pick.
                                      onChange={(v) => setDraft((d) => ({ ...d, location: v, lat: undefined, lng: undefined }))}
                                      onPick={(p) =>
                                        setDraft((d) => ({
                                          ...d,
                                          location: p.address,
                                          venue_name: d.venue_name?.trim() ? d.venue_name : p.name ?? d.venue_name,
                                          lat: p.lat,
                                          lng: p.lng,
                                        }))
                                      }
                                    />
                                  ) : (
                                    <Input
                                      value={(draft[field] as string | null) ?? ''}
                                      onChange={(e) => setDraft((d) => ({ ...d, [field]: e.target.value }))}
                                      placeholder={placeholder}
                                      aria-invalid={missing || undefined}
                                      className={missing ? 'border-destructive' : undefined}
                                    />
                                  )}
                                </label>
                              ))}
                              {draft.neighbourhood !== undefined && (
                                <label className="space-y-1 text-xs text-muted-foreground">
                                  <span>Neighbourhood (optional)</span>
                                  <Input
                                    value={draft.neighbourhood ?? ''}
                                    maxLength={80}
                                    onChange={(e) => setDraft((d) => ({ ...d, neighbourhood: e.target.value }))}
                                    placeholder="e.g. Foz; shown after the venue"
                                  />
                                </label>
                              )}
                            </div>
                          </div>
                          <RepeatFields
                            value={repeat}
                            date={when.date}
                            sourceSays={
                              !row.generate_dates && row.recurrence && row.recurrence !== 'one-off'
                                ? describeRepeat(row.recurrence as Repeat, when.date)
                                : null
                            }
                            onChange={(next) => {
                              setRepeat(next);
                              setRepeatTouched(true);
                            }}
                          />
                          <Textarea
                            rows={4}
                            value={draft.description ?? ''}
                            onChange={(e) =>
                              setDraft((d) => ({ ...d, description: e.target.value }))
                            }
                            placeholder="Description"
                          />
                          {(() => {
                            const n = (draft.description ?? '').trim().split(/\s+/).filter(Boolean).length;
                            return (
                              <p className={`text-xs ${n > 300 ? 'text-destructive' : 'text-muted-foreground'}`}>
                                {n} words{n > 300 ? ' — keep it to 300 or fewer; put practical details in Event details above' : ''}
                              </p>
                            );
                          })()}
                          {templates.length > 0 && (
                            <div className="rounded-md border bg-muted/40 p-2 space-y-2">
                              <p className="text-xs font-medium">
                                Published descriptions from {draft.organizer_name}
                              </p>
                              {templates
                                .filter((t) => t.description !== draft.description)
                                .map((t) => (
                                  <div key={t.id} className="flex items-start gap-2 text-xs">
                                    <div className="flex-1 min-w-0">
                                      <p className="font-medium truncate">
                                        {t.title}
                                        {t.last_starts_at && (
                                          <span className="font-normal text-muted-foreground">
                                            {' · '}
                                            {new Date(t.last_starts_at).toLocaleDateString('en-GB', {
                                              day: 'numeric',
                                              month: 'short',
                                              timeZone: 'Europe/Lisbon',
                                            })}
                                          </span>
                                        )}
                                      </p>
                                      <p className="text-muted-foreground line-clamp-2">{t.description}</p>
                                    </div>
                                    <Button size="sm" variant="outline" onClick={() => applyTemplate(t)}>
                                      Use this
                                    </Button>
                                  </div>
                                ))}
                              {templates.every((t) => t.description === draft.description) && (
                                <p className="text-xs text-muted-foreground">This description is the published one.</p>
                              )}
                            </div>
                          )}
                          <Input
                            type="url"
                            value={draft.image_url ?? ''}
                            onChange={(e) => setDraft((d) => ({ ...d, image_url: e.target.value }))}
                            placeholder="Cover image link (https://…)"
                          />
                          <div className="space-y-1">
                            <label htmlFor={`register-url-${row.id}`} className="text-xs font-medium text-foreground">
                              Registration link
                            </label>
                            <Input
                              id={`register-url-${row.id}`}
                              type="url"
                              value={draft.register_url ?? ''}
                              onChange={(e) => setDraft((d) => ({ ...d, register_url: e.target.value }))}
                              placeholder="The organiser's own page (https://…)"
                            />
                            <p className="text-xs text-muted-foreground">
                              Replaces the {SOURCE_LABELS[row.source] ?? row.source} link on the event. Leave empty to keep that link.
                            </p>
                          </div>
                          <Textarea
                            rows={3}
                            maxLength={1500}
                            value={draft.organizer_bio ?? ''}
                            onChange={(e) => setDraft((d) => ({ ...d, organizer_bio: e.target.value }))}
                            placeholder={`Host bio (optional): a few lines from ${draft.organizer_name || 'the host'} about themselves. Shown as "About the host".`}
                          />
                          {draft.host_message !== undefined && (
                            <Textarea
                              rows={3}
                              maxLength={1000}
                              value={draft.host_message ?? ''}
                              onChange={(e) => setDraft((d) => ({ ...d, host_message: e.target.value }))}
                              placeholder={`Message to attendees (optional): from ${draft.organizer_name || 'the host'}, shown first in the group chat to everyone who registers.`}
                            />
                          )}
                          <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                            <Select
                              value={draft.category ?? ''}
                              onValueChange={(v) => setDraft((d) => ({ ...d, category: v }))}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Category" />
                              </SelectTrigger>
                              <SelectContent>
                                {EVENT_CATEGORIES.map((c) => (
                                  <SelectItem key={c} value={c}>
                                    {c}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            {(
                              [
                                ['vibe', VIBE],
                                ['group_size', GROUP],
                              ] as const
                            ).map(([field, options]) => (
                              <Select
                                key={field}
                                value={(draft[field] as string) ?? ''}
                                onValueChange={(v) => setDraft((d) => ({ ...d, [field]: v }))}
                              >
                                <SelectTrigger>
                                  <SelectValue placeholder={field.replace('_', ' ')} />
                                </SelectTrigger>
                                <SelectContent>
                                  {options.map((o) => (
                                    <SelectItem key={o} value={o}>
                                      {o}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            ))}
                          </div>
                          <EventFlagToggles
                            value={{
                              women_only: !!draft.women_only,
                              lgbtq_friendly: !!draft.lgbtq_friendly,
                              pet_friendly: !!draft.pet_friendly,
                              good_first_event: !!draft.good_first_event,
                            }}
                            onChange={(flags) => setDraft((d) => ({ ...d, ...flags }))}
                          />
                          <label className="flex items-center gap-2 text-sm">
                            <Checkbox
                              checked={(draft.tags ?? []).includes('sync-partner')}
                              onCheckedChange={(v) =>
                                setDraft((d) => {
                                  const rest = (d.tags ?? []).filter((t) => t !== 'sync-partner');
                                  return { ...d, tags: v === true ? [...rest, 'sync-partner'] : rest };
                                })
                              }
                            />
                            SYNC partner (shows the SYNC Partner badge)
                          </label>
                          <label className="flex items-center gap-2 text-sm">
                            <Checkbox
                              checked={(draft.tags ?? []).includes('unlisted')}
                              onCheckedChange={(v) =>
                                setDraft((d) => {
                                  const rest = (d.tags ?? []).filter((t) => t !== 'unlisted' && (v !== true || t !== 'featured'));
                                  return { ...d, tags: v === true ? [...rest, 'unlisted'] : rest };
                                })
                              }
                            />
                            Private: only people with the link can find it (not in the feed, search or partners)
                          </label>
                          {/* Capacity, as checked on the event's own page. */}
                          <label className="flex items-center gap-2 text-sm">
                            <Checkbox
                              checked={(draft.tags ?? []).includes('sold-out')}
                              onCheckedChange={(v) =>
                                setDraft((d) => {
                                  const rest = (d.tags ?? []).filter((t) => t !== 'sold-out' && t !== 'platform-waitlist');
                                  return { ...d, tags: v === true ? [...rest, 'sold-out'] : rest };
                                })
                              }
                            />
                            Event full (the button reads Event Full)
                          </label>
                          {(draft.tags ?? []).includes('sold-out') && (
                            <label className="flex items-center gap-2 text-sm pl-6">
                              <Checkbox
                                checked={(draft.tags ?? []).includes('platform-waitlist')}
                                onCheckedChange={(v) =>
                                  setDraft((d) => {
                                    const rest = (d.tags ?? []).filter((t) => t !== 'platform-waitlist');
                                    return { ...d, tags: v === true ? [...rest, 'platform-waitlist'] : rest };
                                  })
                                }
                              />
                              Its platform keeps a waitlist (adds a link to it on the card)
                            </label>
                          )}
                          {row.series_key && row.generate_dates && (
                            <label className="flex items-center gap-2 text-sm">
                              <Checkbox checked={applyAll} onCheckedChange={(v) => setApplyAll(v === true)} />
                              Apply these changes to all upcoming dates in this series
                            </label>
                          )}
                          <div className="flex gap-2">
                            <Button size="sm" disabled={busy === row.id} onClick={() => saveEdit(row.id)}>
                              Save
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <h2 className="font-semibold text-foreground leading-snug">{row.title}</h2>
                          {row.description && (
                            <p className="text-sm text-muted-foreground line-clamp-3">
                              {row.description}
                            </p>
                          )}
                          <p className="text-xs text-muted-foreground">
                            {[row.venue_name, row.location, row.organizer_name]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                          <div className="flex flex-wrap gap-1.5 text-xs">
                            {[row.category, row.vibe, row.group_size]
                              .filter(Boolean)
                              .map((t) => (
                                <Badge key={t as string} variant="outline">
                                  {t}
                                </Badge>
                              ))}
                          </div>
                        </>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {tab !== 'approved' && (
                          <Button
                            size="sm"
                            disabled={busy === row.id}
                            onClick={() => setStatus([row.id], 'approved')}
                          >
                            <Check className="h-4 w-4 mr-1" /> Publish
                          </Button>
                        )}
                        {tab !== 'rejected' && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy === row.id}
                            onClick={() => setStatus([row.id], 'rejected')}
                          >
                            <X className="h-4 w-4 mr-1" /> Hide
                          </Button>
                        )}
                        {tab !== 'rejected' && <RemoveEventDialog event={row} onRemoved={load} />}
                        {tab !== 'pending' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy === row.id}
                            onClick={() => {
                              // Waiting only holds events 24+ hours away: a sooner one
                              // would vanish from the queue and be hidden within the hour.
                              if (new Date(row.starts_at).getTime() < Date.now() + 24 * 3600_000) {
                                toast({
                                  title: 'Starts within 24 hours',
                                  description:
                                    'Waiting only holds events at least 24 hours away, so it would be hidden. Use Edit to fix it while it stays published, or Hide it.',
                                });
                                return;
                              }
                              setStatus([row.id], 'pending');
                            }}
                          >
                            <RotateCcw className="h-4 w-4 mr-1" /> Back to review
                          </Button>
                        )}
                        {tab === 'approved' && (
                          <Button size="sm" variant="ghost" asChild>
                            <Link to={`/host/checkin/${row.id}`}>
                              <QrCode className="h-4 w-4 mr-1" /> Check-in QR
                            </Link>
                          </Button>
                        )}
                        {tab !== 'rejected' && row.tags?.includes('unlisted') && (
                          <Button size="sm" variant="ghost" onClick={() => copyPrivateLink(row.id)}>
                            <Link2 className="h-4 w-4 mr-1" /> Copy private link
                          </Button>
                        )}
                        {tab !== 'rejected' && !row.tags?.includes('unlisted') && (
                          <Button
                            size="sm"
                            variant={row.tags?.includes('featured') ? 'secondary' : 'ghost'}
                            disabled={busy === row.id}
                            onClick={() => toggleFeatured(row)}
                          >
                            <Star className="h-4 w-4 mr-1" />
                            {row.tags?.includes('featured') ? 'Featured' : 'Feature'}
                          </Button>
                        )}
                        {!row.image_url && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy === row.id}
                            onClick={() => photoFromLink(row)}
                          >
                            <Link2 className="h-4 w-4 mr-1" /> Use photo from link
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" asChild disabled={busy === row.id}>
                          <label className="cursor-pointer">
                            {busy === row.id ? (
                              <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                            ) : (
                              <ImagePlus className="h-4 w-4 mr-1" />
                            )}
                            {row.image_url ? 'Change photo' : 'Add photo'}
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp,image/gif"
                              className="sr-only"
                              disabled={busy === row.id}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (file) uploadPhoto(row, file);
                              }}
                            />
                          </label>
                        </Button>
                        {!isEditing && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => startEdit(row)}
                          >
                            <Pencil className="h-4 w-4 mr-1" /> Edit
                          </Button>
                        )}
                        {row.source_url && (
                          <Button size="sm" variant="ghost" asChild>
                            <a href={row.source_url} target="_blank" rel="noreferrer">
                              <ExternalLink className="h-4 w-4 mr-1" /> Original
                            </a>
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            {selectedRows.length > 0 && <div className="h-28" aria-hidden />}
          </TabsContent>
        </Tabs>
      </div>

      {/* Hidden while an event is open in Edit, so it never covers the form. */}
      {selectedRows.length > 0 && !PANEL_TABS.includes(tab) && !editing && (
        <div className="fixed inset-x-0 bottom-4 z-40 px-4" role="region" aria-label="Bulk actions">
          <div className="mx-auto max-w-4xl rounded-xl border border-border bg-card shadow-lg p-3 flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-foreground mr-1">{selectedRows.length} selected</span>
            {tab !== 'approved' && (
              <Button size="sm" disabled={busy === 'bulk'} onClick={() => bulkStatus('approved')}>
                Publish
              </Button>
            )}
            {tab !== 'rejected' && (
              <Button size="sm" variant="outline" disabled={busy === 'bulk'} onClick={() => bulkStatus('rejected')}>
                Hide
              </Button>
            )}
            {tab !== 'rejected' && (
              <Button size="sm" variant="outline" disabled={busy === 'bulk'} onClick={() => setConfirmRemove(true)}>
                Remove
              </Button>
            )}
            {tab !== 'rejected' && (
              <>
                <Button size="sm" variant="ghost" disabled={busy === 'bulk'} onClick={() => bulkFeature(true)}>
                  Feature
                </Button>
                <Button size="sm" variant="ghost" disabled={busy === 'bulk'} onClick={() => bulkFeature(false)}>
                  Unfeature
                </Button>
              </>
            )}
            {SPOTLIGHTS.length > 0 && (
              <div className="flex items-center gap-2">
                <Select value={SPOTLIGHTS.some((sp) => sp.id === sectionPick) ? sectionPick : SPOTLIGHTS[0].id} onValueChange={setSectionPick}>
                  <SelectTrigger className="h-9 w-[170px]" aria-label="Homefeed section">
                    <SelectValue placeholder="Section" />
                  </SelectTrigger>
                  <SelectContent>
                    {SPOTLIGHTS.map((sp) => (
                      <SelectItem key={sp.id} value={sp.id}>
                        {sp.headline}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button size="sm" variant="outline" disabled={busy === 'bulk'} onClick={() => bulkSection(true)}>
                  Add to section
                </Button>
                <Button size="sm" variant="ghost" disabled={busy === 'bulk'} onClick={() => bulkSection(false)}>
                  Take out
                </Button>
              </div>
            )}
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
          </div>
        </div>
      )}

      <AddSectionDialog
        open={sectionDialog}
        onOpenChange={setSectionDialog}
        editing={editingSection}
        onEdit={setEditingSection}
      />

      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {eventsLabel(selectedRows.length)} from SYNC?</AlertDialogTitle>
            <AlertDialogDescription>
              They are hidden and the collector won't add these listings again. To skip a whole series, organiser or
              title instead, use Remove on a single event. You can undo this in the Hidden tab.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={bulkRemove}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default CuratePage;
