import { soonestFirst } from '@/lib/feedFilters';
import { nextDatesOnly } from '@/lib/series';
import { useMemo, useState } from 'react';
import { withSampleDate } from '@/lib/sampleDates';
import { useEvents } from '@/context/EventsContext';
import { useActivityHistory } from '@/context/ActivityHistoryContext';
import { Event, Participant } from '@/types/event';
import ExpandableEventGrid from './ExpandableEventGrid';
import EventCarousel from './EventCarousel';
import { matchesInterests } from '@/lib/userProfile';



interface Props {
  onAttend: (id: string) => void;
  onParticipantClick?: (p: Participant) => void;
  onOpenGroupChat?: (e: Event) => void;
  interests?: string[];
}

// Anchor events across the next couple of weeks
const WEEK_OFFSETS = [1, 3, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].map(d => d * 24 * 60 * 60 * 1000);


const FriendsLoveSection = ({ onAttend, onParticipantClick, onOpenGroupChat, interests = [] }: Props) => {
  const { events: mockEvents } = useEvents();
  const { connectionIds: following } = useActivityHistory();

  const events: Event[] = useMemo(() => {
    // Find events your connections attend regularly (in participants OR recurring series match)
    // One card per repeating event: its next date.
    const pool0 = nextDatesOnly(mockEvents.filter(e => matchesInterests(e, interests)));
    const scored = pool0.map(e => {
      let score = 0;
      const friendsAttending: Participant[] = [];
      e.participants.forEach(p => {
        if (following.has(p.id)) {
          friendsAttending.push(p);
          score += 2;
          // Bonus if event is in their recurring series
          if (e.seriesId && p.recurringSeries?.some(s => s.toLowerCase().includes(e.seriesId!.toLowerCase().replace('-', ' ')))) {
            score += 3;
          }
        }
      });
      return { event: e, score, friendsAttending };
    });

    let pool = scored.filter(s => s.score > 0).sort((a, b) => b.score - a.score);
    // Fallback when there are no connections yet: show popular recurring events
    if (pool.length === 0) {
      pool = pool0
        .filter(e => e.recurrence && e.recurrence !== 'one-off')
        .slice(0, 13)
        .map(e => ({ event: e, score: 1, friendsAttending: [] }));
    }
    // The 13 strongest, shown soonest first.
    return soonestFirst(pool.slice(0, 13).map((s, i) => withSampleDate(s.event, Date.now() + WEEK_OFFSETS[i % WEEK_OFFSETS.length])));
  }, [mockEvents, following, interests]);

  // Driven by people, not topics, so the feed's filter bar doesn't apply here.
  const [showAll, setShowAll] = useState(false);
  const visible = events;

  // Shown to every member, new ones included: with no connections yet it lists
  // recurring events from their interests, the easiest way to start a habit.
  if (events.length === 0) return null;

  return (
    <section className="py-8 md:py-12">
      <div className="container px-4 md:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
          <div>
            <h2 className="text-xl md:text-2xl font-light tracking-[0.015em] text-foreground">
              Build a new habit and find your people
            </h2>
            <p className="text-sm text-muted-foreground mt-1 max-w-prose">
              Friendships grow from seeing the same faces again and again. Going to the same event each week
              turns a room of strangers into people who know your name, and gives your week a steady rhythm
              in a new city.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAll(v => !v)}
            className="text-sm font-semibold text-primary-text hover:underline"
          >
            {showAll ? 'Show as carousel' : `See all (${visible.length})`}
          </button>
        </div>

        {visible.length === 0 ? (
          <p className="text-sm text-muted-foreground py-8 text-center">No events yet.</p>
        ) : showAll ? (
          <ExpandableEventGrid
            events={visible}
            onAttend={onAttend}
            onParticipantClick={onParticipantClick}
            onOpenGroupChat={onOpenGroupChat}
          />
        ) : (
          <EventCarousel
            events={visible}
            onAttend={onAttend}
            onParticipantClick={onParticipantClick}
            onOpenGroupChat={onOpenGroupChat}
          />
        )}

      </div>

    </section>
  );
};

export default FriendsLoveSection;
