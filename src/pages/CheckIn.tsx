import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Calendar, Clock, MapPin } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useAdmin } from '@/hooks/useAdmin';
import { useAttending } from '@/context/AttendingContext';
import { primaryCta, secondaryLink } from '@/lib/ctaStyles';
import { cn } from '@/lib/utils';
import {
  CheckinEvent,
  checkIn,
  cleanCode,
  fetchCheckinEvent,
  formatDay,
  formatTime,
  windowLabel,
} from '@/lib/checkin';
import { setReturnTo } from '@/lib/returnTo';
import {
  loadTaggablePeople,
  refreshConnectionsDb,
  sendTagsDb,
  useConnectionsDb,
} from '@/lib/connectionsDb';
import type { Participant } from '@/types/event';
import PushPrompt from '@/components/PushPrompt';

const REFRESH_MS = 30_000;

/**
 * Live check-in (/checkin/:code), opened from the QR code at the venue or the link in the group chat.
 * Guests sign up or log in and come straight back here; then they're checked in and see who else is
 * here, and can connect with them. Connecting sends the same private tag as after an event: when both
 * people connect, they're connected and can message each other.
 */
const CheckIn = () => {
  const { code: rawCode } = useParams();
  const code = cleanCode(rawCode);
  const [params] = useSearchParams();
  const auto = params.get('auto') === '1';
  const navigate = useNavigate();
  const { toast } = useToast();
  // The admin account can check in outside the window (the database allows it too), for testing.
  const { isAdmin } = useAdmin();
  const { setAttending } = useAttending();

  const [ev, setEv] = useState<CheckinEvent | null | undefined>(undefined);
  const [session, setSession] = useState<'unknown' | 'guest' | 'member'>('unknown');
  const [busy, setBusy] = useState(false);
  const [checkedIn, setCheckedIn] = useState(false);
  const autoTried = useRef(false);

  const load = useCallback(async () => {
    if (!code) return setEv(null);
    const found = await fetchCheckinEvent(code);
    setEv(found);
    if (found?.meCheckedIn) setCheckedIn(true);
  }, [code]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session ? 'member' : 'guest'));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s ? 'member' : 'guest');
      void load(); // "me_checked_in" depends on who is signed in
    });
    return () => sub.subscription.unsubscribe();
  }, [load]);

  const doCheckIn = useCallback(async () => {
    if (!code) return;
    setBusy(true);
    const error = await checkIn(code);
    setBusy(false);
    if (error) {
      toast({ title: 'Could not check you in', description: error, variant: 'destructive' });
      return;
    }
    setCheckedIn(true);
    // Also on this device's list of events you're going to (calendar › Coming up).
    if (ev?.eventId) setAttending(ev.eventId, true);
    await refreshConnectionsDb();
    void load();
  }, [code, ev?.eventId, load, setAttending, toast]);

  // Back from sign-up or log-in: finish the check-in they started.
  useEffect(() => {
    if (!auto || autoTried.current || session !== 'member' || !ev || checkedIn || !(ev.isOpen || isAdmin)) return;
    autoTried.current = true;
    void doCheckIn();
  }, [auto, session, ev, checkedIn, isAdmin, doCheckIn]);

  const rememberHere = () => {
    if (code) setReturnTo(`/checkin/${code}?auto=1`);
  };

  const withGoogle = async () => {
    rememberHere();
    setBusy(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/signup?via=google` },
    });
    if (error) {
      setBusy(false);
      toast({ title: 'Google sign-in failed', description: error.message, variant: 'destructive' });
    }
  };

  if (ev === undefined || session === 'unknown') {
    return <main className="min-h-screen bg-background" aria-busy="true" />;
  }

  if (ev === null) {
    return (
      <Shell>
        <h1 className="font-display text-[28px] font-bold leading-9 text-[#C1694F]">This check-in link isn’t working</h1>
        <p className="text-base text-muted-foreground">
          Ask the host for the current QR code or link, or find the event on SYNC.
        </p>
        <Link to="/" className={cn(primaryCta, 'items-center justify-center rounded-full')}>
          Go to SYNC
        </Link>
      </Shell>
    );
  }

  if (session === 'member' && checkedIn) {
    return <WhosHere ev={ev} onDone={() => navigate('/')} />;
  }

  const live = ev.isOpen;
  const canCheckIn = live || isAdmin;

  return (
    <Shell>
      {live && (
        <p className="flex items-center gap-2 text-sm font-semibold text-[#586A66]">
          <span className="h-2.5 w-2.5 rounded-full bg-[#586A66]" aria-hidden="true" />
          Live now · {ev.checkedInCount} {ev.checkedInCount === 1 ? 'person' : 'people'} checked in
        </p>
      )}
      <h1 className="font-display text-[32px] font-bold leading-10 text-[#C1694F]">
        {live ? 'You made it. See who else is here.' : 'Check in at the event'}
      </h1>

      <EventSummary ev={ev} />

      <p className="text-base text-muted-foreground">
        Check in to see who’s here and connect before you leave. It takes under a minute.
      </p>

      <div className="mt-auto flex flex-col gap-3 pt-4">
        {session === 'member' ? (
          <button
            type="button"
            onClick={doCheckIn}
            disabled={busy || !canCheckIn}
            className={cn(primaryCta, 'items-center justify-center rounded-full font-bold')}
          >
            {busy ? 'Checking you in…' : 'Check in'}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={withGoogle}
              disabled={busy || !live}
              className={cn(primaryCta, 'items-center justify-center rounded-full font-bold')}
            >
              Check in with Google
            </button>
            <Link
              to="/signup"
              onClick={rememberHere}
              aria-disabled={!live}
              className={cn(
                'mx-auto flex h-12 w-full max-w-md items-center justify-center rounded-full border border-[#974B35] bg-[#FCEBCA] px-6 text-base font-bold text-[#974B35]',
                !live && 'pointer-events-none opacity-40',
              )}
            >
              Sign up with email
            </Link>
            <Link to="/login" onClick={rememberHere} className={secondaryLink}>
              Already on SYNC? Log in
            </Link>
          </>
        )}
        <p className="text-center text-xs text-muted-foreground">{windowLabel(ev)}</p>
      </div>
    </Shell>
  );
};

const Shell = ({ children }: { children: React.ReactNode }) => (
  <main className="min-h-screen bg-background">
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col gap-6 px-4 pb-8 pt-12">{children}</div>
  </main>
);

const EventSummary = ({ ev }: { ev: CheckinEvent }) => (
  <section className="overflow-hidden rounded-[20px] bg-event-card shadow-card" aria-label="Event">
    {ev.imageUrl && <img src={ev.imageUrl} alt="" className="h-28 w-full object-cover" />}
    <div className="flex flex-col gap-2 px-6 pb-6 pt-5">
      <h2 className="text-[19px] font-bold leading-6 text-[#974B35]">{ev.title}</h2>
      {ev.organizerName && <p className="text-sm text-[#586A66]">by {ev.organizerName}</p>}
      <ul className="mt-1 flex flex-col gap-1.5 text-sm text-[#586A66]">
        <li className="flex items-center gap-2">
          <Calendar className="h-[18px] w-[18px] text-[#974B35]" aria-hidden="true" />
          {formatDay(ev.startsAt)}
        </li>
        <li className="flex items-center gap-2">
          <Clock className="h-[18px] w-[18px] text-[#974B35]" aria-hidden="true" />
          {formatTime(ev.startsAt)}
          {ev.endsAt ? `–${formatTime(ev.endsAt)}` : ''}
        </li>
        {(ev.venueName || ev.location) && (
          <li className="flex items-center gap-2">
            <MapPin className="h-[18px] w-[18px] text-[#974B35]" aria-hidden="true" />
            {[ev.venueName, ev.location].filter(Boolean).join(', ')}
          </li>
        )}
      </ul>
    </div>
  </section>
);

const WhosHere = ({ ev, onDone }: { ev: CheckinEvent; onDone: () => void }) => {
  const db = useConnectionsDb();
  const { toast } = useToast();
  const [people, setPeople] = useState<Participant[] | null>(null);
  const [sending, setSending] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!db.userId) return;
    setPeople(await loadTaggablePeople(ev.eventId));
  }, [db.userId, ev.eventId]);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), REFRESH_MS);
    return () => window.clearInterval(id);
  }, [refresh]);

  const connect = async (person: Participant) => {
    setSending(person.id);
    const { mutual, error } = await sendTagsDb(ev.eventId, [person.id]);
    setSending(null);
    if (error) {
      toast({ title: 'Could not connect', description: error, variant: 'destructive' });
      return;
    }
    toast(
      mutual.includes(person.id)
        ? { title: `You and ${person.name} are connected`, description: 'You can message each other now.' }
        : { title: 'Sent', description: `When ${person.name} connects with you too, you’ll be connected.` },
    );
  };

  const count = (people?.length ?? 0) + 1;

  return (
    <Shell>
      <section className="flex flex-col gap-1 rounded-[20px] bg-[#FFECD2] px-6 py-5">
        <h1 className="font-display text-[28px] font-bold leading-9 text-[#C1694F]">You’re checked in</h1>
        <p className="text-sm text-[#57514D]">
          {ev.title}
          {ev.venueName ? ` · ${ev.venueName}` : ''} · {count} {count === 1 ? 'person' : 'people'} here
        </p>
      </section>

      <PushPrompt reason="Get a nudge after the event to rate it and tag the people you met." />

      <p className="rounded-[20px] bg-white px-5 py-4 text-sm text-muted-foreground shadow-card">
        Tap Connect on anyone you’ve met. Only they can connect back, and when they do, you can message each other.
      </p>

      <section aria-labelledby="whos-here" className="flex flex-col gap-1">
        <h2 id="whos-here" className="mb-2 text-[19px] font-semibold leading-6 text-[#5F716D]">
          Who’s here
        </h2>
        {people === null ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : people.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            You’re one of the first. People appear here as they check in.
          </p>
        ) : (
          <ul className="flex flex-col">
            {people.map((p) => {
              const connected = db.connections.has(p.id);
              const sent = db.signals.some((s) => s.taggedId === p.id && s.eventId === ev.eventId);
              return (
                <li key={p.id} className="flex items-center gap-3 py-2">
                  <img src={p.avatar} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover" />
                  <span className="min-w-0 flex-1 truncate text-base font-semibold">{p.name}</span>
                  {connected ? (
                    <span className="inline-flex min-h-11 items-center rounded-full border border-[#586A66] bg-[#ECE7DC] px-4 text-sm font-semibold text-[#586A66]">
                      Connected
                    </span>
                  ) : sent ? (
                    <span className="inline-flex min-h-11 items-center px-4 text-sm font-semibold text-[#586A66]">Sent</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => connect(p)}
                      disabled={sending === p.id}
                      className="min-h-11 rounded-full border border-[#974B35] bg-[#FCEBCA] px-4 text-sm font-bold text-[#974B35] disabled:opacity-40"
                      aria-label={`Connect with ${p.name}`}
                    >
                      Connect
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="mt-auto flex flex-col gap-2 pt-4">
        <p className="text-center text-xs text-muted-foreground">
          You can come back to this page from your calendar for 72 hours after the event.
        </p>
        <button type="button" onClick={onDone} className={cn(primaryCta, 'items-center justify-center rounded-full font-bold')}>
          Done for now
        </button>
      </div>
    </Shell>
  );
};

export default CheckIn;
