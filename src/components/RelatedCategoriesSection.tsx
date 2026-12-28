import { nextDatesOnly } from '@/lib/series';
import { useMemo } from 'react';
import { Plus } from 'lucide-react';
import { useEvents } from '@/context/EventsContext';
import { FeedFilters, interestLabel, interestScope, thinFeedSuggestions } from '@/lib/feedFilters';
import { Event, Participant } from '@/types/event';
import EventCarousel from './EventCarousel';

interface Props {
  filters: FeedFilters;
  profileInterests: string[];
  onChange: (f: FeedFilters) => void;
  onAttend: (id: string) => void;
  onParticipantClick?: (p: Participant) => void;
  onOpenGroupChat?: (e: Event) => void;
}

/**
 * Shown only when the interests in use have fewer than 3 events in the next 7 days:
 * the nearest interests that do, so the feed is never close to empty.
 */
const RelatedCategoriesSection = ({ filters, profileInterests, onChange, onAttend, onParticipantClick, onOpenGroupChat }: Props) => {
  const { events, loading } = useEvents();
  const thin = useMemo(
    () => (loading ? null : thinFeedSuggestions(events, filters, profileInterests)),
    [events, loading, filters, profileInterests],
  );
  if (!thin) return null;

  const title = filters.interests.length
    ? `Quiet week for ${filters.interests.map(interestLabel).join(' and ')}`
    : 'A quiet week for your interests';

  const add = (id: string) => onChange({ ...filters, interests: [...interestScope(filters, profileInterests), id] });

  return (
    <section aria-labelledby="related-categories-title" className="py-8 md:py-10">
      <div className="container px-4 md:px-6">
        <h2 id="related-categories-title" className="text-xl md:text-2xl font-light tracking-[0.015em] text-foreground">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground mt-1">Close to it, with events in the next 7 days.</p>
        <div className="flex flex-wrap gap-2 mt-4 mb-5">
          {thin.related.map(r => (
            <button
              key={r.id}
              type="button"
              onClick={() => add(r.id)}
              aria-label={`Add ${interestLabel(r.id)} to your feed, ${r.count} ${r.count === 1 ? 'event' : 'events'} this week`}
              className="inline-flex items-center gap-1 min-h-9 px-3.5 rounded-full text-sm font-semibold text-primary-text border border-primary-text/50 bg-background hover:bg-primary-text/10 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {interestLabel(r.id)}
              <span className="font-normal text-muted-foreground">{r.count}</span>
            </button>
          ))}
        </div>
        {thin.events.length > 0 && (
          <EventCarousel
            events={nextDatesOnly(thin.events).slice(0, 9)}
            onAttend={onAttend}
            onParticipantClick={onParticipantClick}
            onOpenGroupChat={onOpenGroupChat}
          />
        )}
      </div>
    </section>
  );
};

export default RelatedCategoriesSection;
