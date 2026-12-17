import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';

export interface Attendee {
  user_id: string;
  name: string | null;
  photo: string | null;
  registered_at: string;
  confirmed_at: string | null;
  /** Said "I didn't go" after the event. */
  did_not_go_at?: string | null;
}

export interface Review {
  event_id: string;
  rating: 'definitely' | 'maybe' | 'no';
  review: string | null;
  name: string | null;
  photo: string | null;
  created_at: string;
}

const RATING_LABEL: Record<Review['rating'], string> = {
  definitely: 'Definitely',
  maybe: 'Maybe',
  no: 'No',
};

/** "Would bring a friend: 3 definitely, 1 maybe" for an event's reviews. */
export const ratingSummary = (reviews: Review[]) => {
  const counts = (['definitely', 'maybe', 'no'] as const)
    .map(k => [k, reviews.filter(r => r.rating === k).length] as const)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${n} ${k}`);
  return counts.length ? `Would bring a friend: ${counts.join(', ')}` : '';
};

export interface AttendanceEvent {
  event_id: string;
  title: string;
  starts_at: string;
  organizer_name: string | null;
  registered: number;
  turned_up: number;
  attendees: Attendee[];
}

export interface MatchBlockPair {
  blocker_id: string;
  blocked_id: string;
  blocker_name: string | null;
  blocked_name: string | null;
}

/** Pairs at this event who asked not to be matched, as "Ana Silva and Rui Costa". */
export const blockedPairsAt = (attendees: Attendee[], blocks: MatchBlockPair[]): string[] => {
  const here = new Set(attendees.map(a => a.user_id));
  const seen = new Set<string>();
  return blocks
    .filter(b => here.has(b.blocker_id) && here.has(b.blocked_id))
    .filter(b => {
      const key = [b.blocker_id, b.blocked_id].sort().join(':');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map(b => `${b.blocker_name ?? 'A member'} and ${b.blocked_name ?? 'a member'}`);
};

const porto = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(iso).toLocaleString('en-GB', { ...opts, timeZone: 'Europe/Lisbon' });

/** "Sat 12 Dec, 10:00" in Porto time. */
export const attendanceWhen = (iso: string) =>
  `${porto(iso, { weekday: 'short', day: 'numeric', month: 'short' })}, ${porto(iso, { hour: '2-digit', minute: '2-digit', hour12: false })}`;

/** Share of registered members who turned up, as a whole percentage. */
export const showRate = (registered: number, turnedUp: number) =>
  registered > 0 ? Math.round((100 * turnedUp) / registered) : 0;

/** Who registered for each event and who turned up. Admin only (admin_attendance checks is_sync_admin). */
export default function AttendancePanel() {
  const { toast } = useToast();
  const [rows, setRows] = useState<AttendanceEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [when, setWhen] = useState<'past' | 'upcoming'>('past');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [blocks, setBlocks] = useState<MatchBlockPair[]>([]);

  // Members who removed a connection and asked not to be matched again: never pair them.
  useEffect(() => {
    supabase.rpc('admin_match_blocks').then(({ data, error }) => {
      if (!error && Array.isArray(data)) setBlocks(data as MatchBlockPair[]);
    });
  }, []);

  useEffect(() => {
    supabase.rpc('admin_event_reviews', { p_days_back: 90 }).then(({ data, error }) => {
      if (!error) setReviews((data ?? []) as Review[]);
    });
  }, []);

  const reviewsByEvent = useMemo(() => {
    const m = new Map<string, Review[]>();
    for (const r of reviews) m.set(r.event_id, [...(m.get(r.event_id) ?? []), r]);
    return m;
  }, [reviews]);

  useEffect(() => {
    let cancelled = false;
    supabase.rpc('admin_attendance', { p_days_back: 90 }).then(({ data, error }) => {
      if (cancelled) return;
      setLoading(false);
      if (error) {
        toast({ title: "Couldn't load attendance", description: error.message, variant: 'destructive' });
        return;
      }
      setRows((data ?? []) as unknown as AttendanceEvent[]);
    });
    return () => {
      cancelled = true;
    };
  }, [toast]);

  const now = Date.now();
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter(r => (when === 'past' ? Date.parse(r.starts_at) < now : Date.parse(r.starts_at) >= now))
      .filter(r => !q || r.title.toLowerCase().includes(q) || (r.organizer_name ?? '').toLowerCase().includes(q))
      .sort((a, b) =>
        when === 'past'
          ? Date.parse(b.starts_at) - Date.parse(a.starts_at)
          : Date.parse(a.starts_at) - Date.parse(b.starts_at),
      );
  }, [rows, when, query, now]);

  const totals = useMemo(
    () => visible.reduce((t, r) => ({ registered: t.registered + r.registered, turnedUp: t.turnedUp + r.turned_up }), { registered: 0, turnedUp: 0 }),
    [visible],
  );

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const tab = (value: 'past' | 'upcoming', label: string) => (
    <button
      type="button"
      aria-pressed={when === value}
      onClick={() => { setWhen(value); setOpen(null); }}
      className={`text-sm ${when === value ? 'font-semibold text-foreground underline underline-offset-4' : 'text-muted-foreground hover:text-foreground'}`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          {tab('past', 'Past 90 days')}
          {tab('upcoming', 'Upcoming')}
        </div>
        <Input
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search events or hosts"
          className="w-full sm:w-64"
          aria-label="Search events or hosts"
        />
      </div>

      {visible.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {when === 'past'
            ? `${totals.registered} registrations across ${visible.length} events, ${totals.turnedUp} turned up (${showRate(totals.registered, totals.turnedUp)}%).`
            : `${totals.registered} registrations across ${visible.length} upcoming events.`}
        </p>
      )}

      {visible.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {query ? 'No events match that search.' : when === 'past' ? 'No registrations in the past 90 days.' : 'No registrations for upcoming events yet.'}
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {visible.map(ev => {
            const isOpen = open === ev.event_id;
            const past = Date.parse(ev.starts_at) < now;
            return (
              <li key={ev.event_id}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : ev.event_id)}
                  className="flex w-full items-start justify-between gap-4 py-4 text-left"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">{ev.title}</p>
                    <p className="text-sm text-muted-foreground">
                      {attendanceWhen(ev.starts_at)}
                      {ev.organizer_name ? ` · ${ev.organizer_name}` : ''}
                    </p>
                    {ratingSummary(reviewsByEvent.get(ev.event_id) ?? []) && (
                      <p className="text-sm text-muted-foreground">{ratingSummary(reviewsByEvent.get(ev.event_id) ?? [])}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <p className="text-right text-sm">
                      <span className="text-foreground">{ev.registered} registered</span>
                      {past && (
                        <span className="block text-muted-foreground">
                          {ev.turned_up} turned up ({showRate(ev.registered, ev.turned_up)}%)
                        </span>
                      )}
                    </p>
                    <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                  </div>
                </button>

                {isOpen && (reviewsByEvent.get(ev.event_id) ?? []).length > 0 && (
                  <div className="pb-5">
                    <p className="mb-3 text-sm font-semibold text-foreground">Reviews</p>
                    <ul className="space-y-3">
                      {(reviewsByEvent.get(ev.event_id) ?? []).map((r, i) => (
                        <li key={i} className="text-sm">
                          <p className="text-foreground">
                            {r.name ?? 'A member'} · <span className="text-muted-foreground">{RATING_LABEL[r.rating]}</span>
                          </p>
                          {r.review && <p className="text-muted-foreground">“{r.review}”</p>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {isOpen && blockedPairsAt(ev.attendees, blocks).length > 0 && (
                  <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                    <p className="text-sm font-semibold text-foreground">Don't pair</p>
                    <ul className="mt-1 text-sm text-muted-foreground">
                      {blockedPairsAt(ev.attendees, blocks).map(pair => <li key={pair}>{pair}</li>)}
                    </ul>
                  </div>
                )}

                {isOpen && (
                  <ul className="space-y-3 pb-5">
                    {ev.attendees.map(a => (
                      <li key={a.user_id} className="flex items-center gap-3">
                        {a.photo ? (
                          <img src={a.photo} alt="" className="h-8 w-8 rounded-full object-cover" />
                        ) : (
                          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-xs text-muted-foreground">
                            {(a.name ?? '?').charAt(0).toUpperCase()}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm text-foreground">{a.name ?? 'No name yet'}</p>
                          <p className="text-xs text-muted-foreground">
                            {a.confirmed_at
                              ? `Checked in ${attendanceWhen(a.confirmed_at)}`
                              : a.did_not_go_at
                                ? `Registered ${attendanceWhen(a.registered_at)}, said they didn’t go`
                              : past
                                ? `Registered ${attendanceWhen(a.registered_at)}, didn’t check in`
                                : `Registered ${attendanceWhen(a.registered_at)}`}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
