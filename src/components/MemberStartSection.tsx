import { useMemo, useState } from 'react';
import { Shuffle } from 'lucide-react';
import { Event, Participant } from '@/types/event';
import { useEvents } from '@/context/EventsContext';
import { useAttending } from '@/context/AttendingContext';
import { useActivityHistory } from '@/context/ActivityHistoryContext';
import EventCard from './EventCard';
import { useBeenToAnEvent } from '@/hooks/useBeenToAnEvent';
import {
  activitySteps,
  isFirstEventFriendly,
  isNewcomerFriendly,
  pickFirstEvent,
  pickHappeningToday,
  pickRandomActivity,
} from '@/lib/memberStart';

interface Props {
  profileInterests: string[];
  onAttend: (id: string) => void;
  onParticipantClick?: (p: Participant) => void;
  onOpenGroupChat?: (e: Event) => void;
}

/**
 * The top of a member's home. Before their first event: an easy event to start with.
 * After it: something happening today in one of their interests.
 * (The activity log is on the profile page.)
 */
const MemberStartSection = ({ profileInterests, onAttend, onParticipantClick, onOpenGroupChat }: Props) => {
  const { events, loading } = useEvents();
  const { isAttending, getAttendingEvents } = useAttending();
  const { tags, isConnected } = useActivityHistory();

  const joined = getAttendingEvents(events);
  const mutual = new Set(tags.filter(t => isConnected(t.participantId)).map(t => t.participantId)).size;
  const { next } = activitySteps(joined, mutual);
  const beenToAnEvent = useBeenToAnEvent();
  const isNew = !beenToAnEvent;

  // The first-event card: a joined event if it's an easy first one, else the best pick.
  const firstEvent = useMemo(
    () =>
      (isNew && next && isFirstEventFriendly(next) ? next : null) ??
      pickFirstEvent(events, profileInterests, isAttending),
    [isNew, next, events, profileInterests, isAttending],
  );
  const goingToFirst = !!firstEvent && firstEvent === next;

  // After the first event: something on today in one of their interests.
  const happening = useMemo(
    () => (isNew ? null : pickHappeningToday(events, profileInterests, isAttending)),
    [isNew, events, profileInterests, isAttending],
  );

  // "Choose a random activity for me": swaps the featured card for a random pick, a new one each tap.
  const [randomPick, setRandomPick] = useState<Event | null>(null);
  const [seen, setSeen] = useState<string[]>([]);
  const chooseRandom = () => {
    const current = randomPick?.id ?? (isNew ? firstEvent : happening?.event)?.id;
    const exclude = [...seen, ...(current ? [current] : [])];
    const pick =
      pickRandomActivity(events, profileInterests, isAttending, exclude) ??
      // Run out of new ones: start again from everything except the one showing.
      pickRandomActivity(events, profileInterests, isAttending, current ? [current] : []);
    if (!pick) return;
    setSeen(exclude);
    setRandomPick(pick);
  };
  const featured = randomPick ?? (isNew ? firstEvent : happening?.event) ?? null;
  const heading = randomPick
    ? 'Something different'
    : isNew
      ? goingToFirst ? "You're going" : 'A good place to start'
      : happening?.today ? 'Happening today' : 'Coming up this week';

  // Until SYNC's events arrive the list holds sample events, so show a quiet
  // placeholder of the same shape instead of a made-up pick.
  if (loading) {
    return (
      <section className="py-8" aria-label="Your start in Porto" aria-busy="true">
        <div className="container px-4 md:px-6">
          <div className="max-w-6xl mx-auto">
            <div className="flex flex-col gap-3 max-w-3xl">
              <div className="h-7 w-48 rounded-md bg-muted animate-pulse" />
              <div className="overflow-hidden rounded-2xl bg-sage-deep/15 animate-pulse">
                <div className="h-[340px] bg-sage-deep/20 md:h-[400px]" />
                <div className="h-[116px] md:h-[72px]" />
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="py-8" aria-label="Your start in Porto">
      <div className="container px-4 md:px-6">
        <div id="first-event" className="max-w-6xl mx-auto scroll-mt-32">

          {/* New members: an easy first event. After that: something on today. Either can be swapped for a random pick. */}
          {(isNew || featured) && (
            <div className="flex flex-col gap-3 max-w-3xl">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-xl font-light tracking-[0.015em] text-foreground">{heading}</h2>
                  {isNew && featured && isNewcomerFriendly(featured) && (
                    <span className="rounded-full bg-event-card px-2.5 py-0.5 text-xs font-semibold text-event-card-foreground">
                      Good for newcomers
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  {randomPick && (
                    <button
                      type="button"
                      onClick={() => { setRandomPick(null); setSeen([]); }}
                      className="min-h-9 rounded-full px-3 text-sm text-muted-foreground hover:text-foreground"
                    >
                      Back
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={chooseRandom}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-primary-text px-3.5 text-sm font-medium text-primary-text hover:bg-primary-text/5"
                  >
                    <Shuffle className="h-4 w-4" aria-hidden="true" />
                    Choose a random activity for me
                  </button>
                </div>
              </div>
              {featured ? (
                <EventCard
                  layout="feature"
                  event={featured}
                  onAttend={onAttend}
                  onParticipantClick={onParticipantClick}
                  onOpenGroupChat={onOpenGroupChat}
                />
              ) : (
                <div className="rounded-2xl bg-card p-6 text-sm text-muted-foreground">
                  No coffee meetups, walks or meditation sessions open to everyone in the next two weeks yet. New events land every day.
                </div>
              )}
            </div>
          )}

        </div>
      </div>
    </section>
  );
};

export default MemberStartSection;
