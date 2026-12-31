import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Heart, Bell, Calendar, MapPin } from 'lucide-react';
import { format } from 'date-fns';
import Header from '@/components/Header';
import EventCard from '@/components/EventCard';
import ComingUpSection from '@/components/ComingUpSection';
import CheckedInSection from '@/components/CheckedInSection';
import PostEventReflectionDialog from '@/components/PostEventReflectionDialog';
import { Button } from '@/components/ui/button';
import { getUserProfile } from '@/lib/userProfile';
import { useWishlist } from '@/context/WishlistContext';
import { useActivityHistory } from '@/context/ActivityHistoryContext';
import { mockParticipants } from '@/data/mockData';
import { useEvents } from '@/context/EventsContext';
import { Event, PastAttendance } from '@/types/event';
import { startTime24 } from '@/lib/startTime';
import { useEventMedia } from '@/context/EventMediaContext';
import { useConnectionsDb } from '@/lib/connectionsDb';
import { pastEventsFor } from '@/lib/pastEvents';
import { eventDayLabel } from '@/lib/eventDay';
import { standInPhoto } from '@/lib/liveEvents';
import { secondaryCta } from '@/lib/ctaStyles';

/** Build a minimal Event from a past attendance so the recap dialog can run on it. */
const toRecapEvent = (h: PastAttendance): Event => ({
  id: h.eventId,
  title: h.title,
  description: '',
  date: h.date,
  time: '',
  location: h.location ?? '',
  imageUrl: '',
  source: 'meetup',
    vibe: 'social',
  groupSize: 'medium',
  maxParticipants: 0,
  currentParticipants: h.coAttendeeIds.length,
  participants: mockParticipants.filter(p => h.coAttendeeIds.includes(p.id)),
  category: h.category,
  tags: [],
});

const CalendarPage = () => {
  const isDefault = !getUserProfile();
  const { getWishlistedEvents } = useWishlist();
  const { allEvents: mockEvents } = useEvents();
  const rotatingEvents = mockEvents;
  const wishlist = getWishlistedEvents(rotatingEvents);

  const { history } = useActivityHistory();
  const db = useConnectionsDb();
  const { photosFor } = useEventMedia();
  // Real registrations from the account. The sample history (admin test mode) only fills an empty list.
  const pastEvents = useMemo(() => {
    const real = pastEventsFor(db);
    return real.length || isDefault ? real : history.slice(0, 3).map(toRecapEvent);
  }, [db, history, isDefault]);
  const [recapEvent, setRecapEvent] = useState<Event | null>(null);

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container px-4 md:px-6 py-8 max-w-5xl">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-6">
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>

        <h1 className="text-2xl font-light tracking-[0.015em] mb-8">My calendar</h1>

        {/* Checked in live at an event: back to Who's here while connecting is open */}
        <CheckedInSection />

        {/* Coming Up */}
        <ComingUpSection allEvents={rotatingEvents} />

        {/* Past events */}
        <section className="mb-10">
          <h2 className="mb-4 text-xl font-light tracking-[0.015em]">
            Past events
            {pastEvents.length > 0 && (
              <span className="ml-2 text-sm font-normal tracking-normal text-muted-foreground">({pastEvents.length})</span>
            )}
          </h2>

          {pastEvents.length === 0 ? (
            <div className="text-center py-14 border border-dashed rounded-2xl bg-card/40">
              <p className="text-muted-foreground mb-1">No past events yet.</p>
              <p className="text-sm text-muted-foreground mb-5">Events you attend appear here once they end.</p>
              <Button asChild>
                <Link to="/">Discover events</Link>
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {pastEvents.map(e => (
                <div key={e.id} className="flex flex-col rounded-xl border bg-event-card text-event-card-foreground overflow-hidden hover:shadow-card-hover transition-shadow">
                  {(photosFor(e.id)[0]?.url || e.imageUrl) && (
                    <img
                      src={photosFor(e.id)[0]?.url || e.imageUrl}
                      alt=""
                      className="h-32 w-full object-cover"
                      loading="lazy"
                      onError={standInPhoto}
                    />
                  )}
                  <div className="flex flex-1 flex-col p-4">
                    <p className="font-medium text-sm line-clamp-2">{e.title}</p>
                    <div className="flex items-center gap-1 text-xs text-muted-foreground mt-2">
                      <Calendar className="h-3 w-3" />
                      {eventDayLabel(e)}
                    </div>
                    {(e.venueName || e.location) && (
                      <div className="flex items-center gap-1 text-xs text-muted-foreground mt-1.5 min-w-0">
                        <MapPin className="h-3 w-3 shrink-0" />
                        <span className="truncate">{e.venueName || e.location}</span>
                      </div>
                    )}
                    <div className="mt-auto pt-1">
                      <button type="button" className={secondaryCta} onClick={() => setRecapEvent(e)}>
                        Rate, tag and add photo
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Wishlist */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Heart className="h-5 w-5 text-destructive fill-destructive" />
              <h2 className="text-xl font-light tracking-[0.015em]">My wishlist</h2>
              <span className="text-sm text-muted-foreground">({wishlist.length})</span>
            </div>
          </div>

          <p className="text-sm text-muted-foreground mb-6 flex items-start gap-2 p-3 rounded-lg bg-muted/50">
            <Bell className="h-4 w-4 mt-0.5 shrink-0 text-primary" />
            <span>We'll notify you when a wishlisted event is nearing capacity and 24 hours before it starts.</span>
          </p>

          {wishlist.length === 0 ? (
            <div className="text-center py-16 border border-dashed rounded-2xl">
              <Heart className="h-10 w-10 mx-auto text-muted-foreground/40 mb-3" />
              <p className="text-muted-foreground mb-4">No saved events yet.</p>
              <Button asChild>
                <Link to="/">Browse events</Link>
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {wishlist.map(event => (
                <EventCard key={event.id} event={event} />
              ))}
            </div>
          )}
        </section>

        {/* Quick agenda preview */}
        {wishlist.length > 0 && (
          <section className="mt-10">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-3">Upcoming on your wishlist</h3>
            <ul className="space-y-2">
              {wishlist
                .slice()
                .sort((a, b) => a.date.getTime() - b.date.getTime())
                .slice(0, 5)
                .map(e => (
                  <li key={e.id} className="flex items-center justify-between p-3 rounded-lg border bg-card">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{e.title}</p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                        <Calendar className="h-3 w-3" />
                        {format(e.date, 'EEE, MMM d')} · {startTime24(e.time)}
                      </p>
                    </div>
                  </li>
                ))}
            </ul>
          </section>
        )}
      </main>

      <PostEventReflectionDialog
        event={recapEvent}
        open={!!recapEvent}
        onOpenChange={(open) => { if (!open) setRecapEvent(null); }}
      />
    </div>
  );
};

export default CalendarPage;
