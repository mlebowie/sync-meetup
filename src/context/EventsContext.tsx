import { createContext, useContext, useEffect, useMemo, useState, ReactNode, useSyncExternalStore } from 'react';
import { Event } from '@/types/event';
import { mockEvents } from '@/data/mockData';
import { fetchLiveEvents, sampleFacesFor } from '@/lib/liveEvents';
import { getSamplePeopleOn, subscribeSamplePeople } from '@/lib/testMode';
import { getDailyRotatingEvents } from '@/lib/dailyEvents';

interface EventsContextValue {
  /**
   * Events people can discover: real events from the collector; sample events only while loading or if none
   * were collected. Private (unlisted) events are left out.
   */
  events: Event[];
  /** Every event, private ones included: for opening a shared link or finding an event someone is attending. */
  allEvents: Event[];
  loading: boolean;
  /** True when the list is real collected data rather than the sample set. */
  isLive: boolean;
  updatedAt: Date | null;
  error: string | null;
}

const fallback = () => getDailyRotatingEvents(mockEvents);

const EventsContext = createContext<EventsContextValue>({
  events: [],
  allEvents: [],
  loading: true,
  isLive: false,
  updatedAt: null,
  error: null,
});

export const useEvents = () => useContext(EventsContext);

export const EventsProvider = ({ children }: { children: ReactNode }) => {
  const [live, setLive] = useState<Event[] | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchLiveEvents()
      .then(({ events, updatedAt }) => {
        if (cancelled) return;
        if (events.length) {
          setLive(events);
          setUpdatedAt(updatedAt);
        }
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const sample = useMemo(fallback, []);
  const samplePeopleOn = useSyncExternalStore(subscribeSamplePeople, getSamplePeopleOn);

  // Attendee faces: sample people in admin test mode only. Everyone else sees none until real
  // registrations are stored and shared.
  const allEvents = useMemo(() => {
    const list = live ?? sample;
    return list.map(e => ({
      ...e,
      participants: samplePeopleOn
        ? (e.participants.length ? e.participants : sampleFacesFor(e.id, e.womenOnly ?? false))
        : [],
    }));
  }, [live, sample, samplePeopleOn]);
  const events = useMemo(() => allEvents.filter(e => !e.unlisted), [allEvents]);

  const value = useMemo<EventsContextValue>(
    () => ({
      events,
      allEvents,
      loading,
      isLive: !!live,
      updatedAt,
      error,
    }),
    [events, allEvents, live, loading, updatedAt, error],
  );

  // Render immediately with the sample set so every route (landing, login,
  // calendar) is usable while the real events load in the background.
  return <EventsContext.Provider value={value}>{children}</EventsContext.Provider>;
};
