import { useState, useMemo, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Search, Users, MapPin } from 'lucide-react';

import Header from '@/components/Header';
import { Input } from '@/components/ui/input';
import { useActivityHistory } from '@/context/ActivityHistoryContext';
import { useAttending } from '@/context/AttendingContext';
import { useEvents } from '@/context/EventsContext';
import { activitySteps } from '@/lib/memberStart';
import { Button } from '@/components/ui/button';
import { primaryCta } from '@/lib/ctaStyles';
import { allowRematchDb, findPerson, loadMatchBlocksDb, MatchBlock, useConnectionsDb } from '@/lib/connectionsDb';
import { useToast } from '@/hooks/use-toast';
import ParticipantProfileDialog from '@/components/ParticipantProfileDialog';
import { Participant } from '@/types/event';
import ConnectionNoteField from '@/components/ConnectionNoteField';
import { lastMetAt, metOn } from '@/lib/connectionNotes';

// One relationship: a connection is two people who were at the same event and tagged each other.
// Your own tags stay private until they are returned; there is no one-way following.
type FilterKey = 'connected' | 'tagged';

interface EnrichedParticipant {
  participant: Participant;
  connected: boolean;
  tagged: boolean;
}

const Connections = () => {
  const { tags, history, isConnected } = useActivityHistory();
  const navigate = useNavigate();
  const db = useConnectionsDb();
  // New members haven't been to an event yet: "first"; everyone else: "next".
  const { allEvents: events } = useEvents();
  const { getAttendingEvents } = useAttending();
  const { attended } = activitySteps(getAttendingEvents(events), 0);
  // Ended live events leave the feed, so also count attendance confirmed in the database.
  const confirmedInDb = [...db.attendance.values()].some(a => a.confirmed);
  const ctaLabel = attended.length === 0 && !confirmedInDb ? 'Attend your first event' : 'Attend your next event';
  const [filter, setFilter] = useState<FilterKey>('connected');
  const [taggedEventId, setTaggedEventId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [profileId, setProfileId] = useState<string | null>(null);
  const { toast } = useToast();
  // People you asked not to be matched with (after removing a connection). Only you see this.
  const [blocks, setBlocks] = useState<MatchBlock[]>([]);
  const reloadBlocks = useCallback(() => { void loadMatchBlocksDb().then(setBlocks); }, []);
  // Reload when connections change (a connection was just removed from a profile).
  useEffect(reloadBlocks, [reloadBlocks, db.userId, db.connections]);
  const allowRematch = async (b: MatchBlock) => {
    const error = await allowRematchDb(b.person.id);
    if (error) {
      toast({ title: "Couldn't update this", description: error, variant: 'destructive' });
      return;
    }
    setBlocks(list => list.filter(x => x.person.id !== b.person.id));
    toast({ title: `You can be matched with ${b.person.name.split(' ')[0]} again` });
  };
  const enriched = useMemo<EnrichedParticipant[]>(() => {
    // Everyone you have tagged after an event: connected if they tagged you back, otherwise a private pending tag.
    const ids = new Set<string>([...db.connections.keys(), ...tags.map(t => t.participantId)]);
    return Array.from(ids)
      .map(id => findPerson(id))
      .filter((p): p is Participant => Boolean(p))
      .map(p => ({
        participant: p,
        connected: isConnected(p.id),
        tagged: tags.some(t => t.participantId === p.id),
      }));
    // db.people: names and photos of real members arrive after the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tags, isConnected, db.people, db.connections]);

  const counts = useMemo(
    () => ({
      connected: enriched.filter(e => e.connected).length,
      tagged: enriched.filter(e => e.tagged && !e.connected).length,
    }),
    [enriched],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return enriched
      .filter(e => {
        if (filter === 'connected') return e.connected;
        if (filter === 'tagged') {
          if (!e.tagged || e.connected) return false;
          if (taggedEventId) {
            return tags.some(t => t.participantId === e.participant.id && t.eventId === taggedEventId);
          }
          return true;
        }
        return true;
      })
      .filter(e => {
        if (!q) return true;
        return (
          e.participant.name.toLowerCase().includes(q) ||
          (e.participant.neighborhood ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.connected !== b.connected) return a.connected ? -1 : 1;
        return a.participant.name.localeCompare(b.participant.name);
      });
  }, [enriched, filter, query, taggedEventId, tags]);

  const taggedEvents = useMemo(() => {
    const map = new Map<string, { eventId: string; eventTitle: string; taggedAt: Date; count: number }>();
    tags.forEach(t => {
      const existing = map.get(t.eventId);
      if (existing) {
        existing.count += 1;
        if (t.taggedAt > existing.taggedAt) existing.taggedAt = t.taggedAt;
      } else {
        map.set(t.eventId, { eventId: t.eventId, eventTitle: t.eventTitle, taggedAt: t.taggedAt, count: 1 });
      }
    });
    return Array.from(map.values()).sort((a, b) => +b.taggedAt - +a.taggedAt);
  }, [tags]);

  const pills: { key: FilterKey; label: string }[] = [
    { key: 'connected', label: 'Connections' },
    { key: 'tagged', label: 'Your tags' },
  ];

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container px-4 md:px-6 py-8 max-w-3xl">
        <Link to="/profile" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-6">
          <ArrowLeft className="h-4 w-4" /> Back to profile
        </Link>

        <div className="flex items-center gap-2 mb-6">
          <Users className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-light tracking-[0.015em]">Connections</h1>
          <span className="text-sm text-muted-foreground">({counts.connected})</span>
        </div>

        {/* The two ideas, in one line each, under the tabs below. */}
        <p className="-mt-3 mb-5 text-sm text-muted-foreground">
          {filter === 'connected'
            ? 'People you met at an event who tagged you back. You can message each other and see each other\'s social links.'
            : 'People you tagged who have not tagged you back yet. Only you can see this list.'}
        </p>

        <div className="relative mb-4">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search by name or neighbourhood"
            className="pl-9"
          />
        </div>

        <div className="flex flex-wrap gap-2 mb-6">
          {pills.map(pill => {
            const active = filter === pill.key;
            return (
              <button
                key={pill.key}
                onClick={() => { setFilter(pill.key); if (pill.key !== 'tagged') setTaggedEventId(null); }}
                className={`px-3 py-1.5 text-sm rounded-full border transition-colors ${
                  active
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-card hover:bg-muted border-border text-foreground'
                }`}
              >
                {pill.label}
                <span className={`ml-1.5 text-xs ${active ? 'opacity-80' : 'text-muted-foreground'}`}>
                  {counts[pill.key]}
                </span>
              </button>
            );
          })}
        </div>

        {filter === 'tagged' && taggedEvents.length > 0 && (
          <div className="mb-6 -mt-2">
            <p className="text-xs uppercase tracking-wide text-muted-foreground mb-2">Filter by event</p>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setTaggedEventId(null)}
                className={`px-3 py-1 text-xs rounded-full border transition-colors ${
                  !taggedEventId
                    ? 'bg-accent text-accent-foreground border-accent'
                    : 'bg-card hover:bg-muted border-border'
                }`}
              >
                All events
              </button>
              {taggedEvents.map(ev => {
                const active = taggedEventId === ev.eventId;
                return (
                  <button
                    key={ev.eventId}
                    onClick={() => setTaggedEventId(active ? null : ev.eventId)}
                    className={`px-3 py-1 text-xs rounded-full border transition-colors ${
                      active
                        ? 'bg-accent text-accent-foreground border-accent'
                        : 'bg-card hover:bg-muted border-border'
                    }`}
                  >
                    {ev.eventTitle}
                    <span className="ml-1.5 opacity-70">
                      · {new Date(ev.taggedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}


        {filtered.length === 0 ? (
          <div className="text-center py-16 border border-dashed rounded-2xl">
            <Users className="h-10 w-10 mx-auto text-muted-foreground/40 mb-3" />
            <p className="text-muted-foreground">{filter === 'connected' ? 'No connections yet.' : 'No pending tags.'}</p>
            <p className="text-sm text-muted-foreground/70 mt-1">
              Tag people after an event. When they tag you back, you're connected.
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {filtered.map(({ participant }) => {
              const met = lastMetAt(participant.id, tags, history, db.events);
              const firstName = participant.name.split(' ')[0];
              return (
                <li key={participant.id} className="p-3 rounded-xl border bg-card">
                  <button
                    onClick={() => setProfileId(participant.id)}
                    className="flex w-full items-center gap-3 min-w-0 text-left"
                  >
                    <img
                      src={participant.avatar}
                      alt={participant.name}
                      className="h-12 w-12 rounded-full object-cover shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate">{participant.name}</p>
                      {met && (
                        <p className="text-xs text-muted-foreground truncate mt-0.5">
                          Last met at <span className="text-foreground">{met.title}</span> · {metOn(met.date)}
                        </p>
                      )}
                      {participant.neighborhood && (
                        <p className="flex items-center gap-1 text-xs text-muted-foreground truncate mt-0.5">
                          <MapPin className="h-3 w-3 shrink-0" />
                          <span className="truncate">{participant.neighborhood}</span>
                        </p>
                      )}
                    </div>
                  </button>
                  {/* What you want to remember about them: private, and shown in your 1:1 chat with them too. */}
                  <ConnectionNoteField personId={participant.id} firstName={firstName} className="mt-3" />
                </li>
              );
            })}
          </ul>
        )}

        {blocks.length > 0 && (
          <section className="mt-10">
            <h2 className="text-sm font-semibold text-foreground">Not matched with</h2>
            <p className="text-xs text-muted-foreground mt-0.5 mb-3">
              You won't see each other at events or be paired at matched events. Only you can see this list.
            </p>
            <ul className="space-y-2">
              {blocks.map(b => (
                <li key={b.person.id} className="flex items-center gap-3 p-3 rounded-xl border bg-card">
                  <img src={b.person.avatar} alt="" className="h-9 w-9 rounded-full object-cover shrink-0" />
                  <p className="flex-1 min-w-0 truncate text-sm">{b.person.name}</p>
                  <button
                    type="button"
                    onClick={() => allowRematch(b)}
                    className="text-xs text-primary font-medium hover:underline shrink-0"
                  >
                    Allow again
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Connections only come from events, so the way to grow this list is the next event. */}
        <div className="mt-10">
          <Button type="button" className={primaryCta} onClick={() => navigate('/?find=event')}>
            {ctaLabel}
          </Button>
        </div>

        <ParticipantProfileDialog
          participant={findPerson(profileId)}
          open={!!profileId}
          onOpenChange={open => !open && setProfileId(null)}
        />
      </main>
    </div>
  );
};

export default Connections;
