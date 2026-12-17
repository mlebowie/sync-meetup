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
    const current = randomPick?.id ?? happening?.event.id;
    const exclude = [...seen, ...(current ? [current] : [])];
    const pick =
      pickRandomActivity(events, profileInterests, isAttending, exclude) ??
      // Run out of new ones: start again from everything except the one showing.
      pickRandomActivity(events, profileInterests, isAttending, current ? [current] : []);
    if (!pick) return;
    setSeen(exclude);
    setRandomPick(pick);
  };
  const featured = randomPick ?? happening?.event ?? null;

  // Until SYNC's events arrive the list holds sample events, so show a quiet
  // placeholder of the same shape instead of a made-up pick.
  if (loading) {
    return (
      <section className="py-8" aria-label="Your start in Porto" aria-busy="true">
        <div className="container px-4 md:px-6">
          <div className="max-w-6xl mx-auto">
            <div className="flex flex-col gap-3 max-w-3xl">
              <div className="h-7 w-48 rounded-md bg-muted animate-pulse" />
              <div className="rounded-2xl bg-sage-deep/15 p-4 md:p-5 flex gap-4 md:gap-6 animate-pulse">
                <div className="w-[38%] max-w-[240px] aspect-square rounded-xl bg-sage-deep/20" />
                <div className="flex-1 flex flex-col gap-3 pt-1">
                  <div className="h-5 w-3/4 rounded bg-sage-deep/20" />
                  <div className="h-4 w-1/3 rounded bg-sage-deep/20" />
                  <div className="h-7 w-1/2 rounded-full bg-sage-deep/20" />
                  <div className="h-4 w-2/3 rounded bg-sage-deep/20" />
                </div>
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

          {isNew ? (
            <>
              {/* 1) Try your first event */}
              <div className="flex flex-col gap-3 max-w-3xl">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-xl font-light tracking-[0.015em] text-foreground">
                      {goingToFirst ? "You're going" : 'A good place to start'}
                    </h2>
                    {firstEvent && isNewcomerFriendly(firstEvent) && (
                      <span className="rounded-full bg-event-card px-2.5 py-0.5 text-xs font-semibold text-event-card-foreground">
                        Good for newcomers
                      </span>
                    )}
                  </div>
                </div>
                {firstEvent ? (
                  <EventCard
                    layout="feature"
                    event={firstEvent}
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

            </>
          ) : featured ? (
                <div className="flex flex-col gap-3 max-w-3xl">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-xl font-light tracking-[0.015em] text-foreground">
                      {randomPick ? 'Something different' : happening?.today ? 'Happening today' : 'Coming up this week'}
                    </h2>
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
                        <Shuffle className="h-4 w-4" />
                        Choose a random activity for me
                      </button>
                    </div>
                  </div>
                  <EventCard
                    layout="feature"
                    event={featured}
                    onAttend={onAttend}
                    onParticipantClick={onParticipantClick}
                    onOpenGroupChat={onOpenGroupChat}
                  />
                </div>
          ) : null}

        </div>
      </div>
    </section>
  );
};

export default MemberStartSection;
