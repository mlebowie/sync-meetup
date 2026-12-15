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
}

export interface AttendanceEvent {
  event_id: string;
  title: string;
  starts_at: string;
  organizer_name: string | null;
  registered: number;
  turned_up: number;
  attendees: Attendee[];
}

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
