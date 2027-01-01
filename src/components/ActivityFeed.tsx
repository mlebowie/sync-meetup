import { useState } from 'react';
import { useActivityHistory } from '@/context/ActivityHistoryContext';
import { useEventMedia } from '@/context/EventMediaContext';
import { mockParticipants } from '@/data/mockData';
import { PastAttendance } from '@/types/event';
import { formatDistanceToNow } from 'date-fns';
import { CheckCircle2, Camera } from 'lucide-react';
import PastEventRecapDialog from './PastEventRecapDialog';
import FindFirstEventPrompt from './FindFirstEventPrompt';

const ActivityFeed = () => {
  const { history } = useActivityHistory();
  const { photosFor } = useEventMedia();
  const [recap, setRecap] = useState<PastAttendance | null>(null);

  const items = [...history].sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 6);

  return (
    <section className="py-8 md:py-12">
      <div className="container px-4 md:px-6">
        <div className="max-w-5xl mx-auto">
          <div className="flex items-baseline justify-between mb-5">
            <h2 className="text-xl md:text-2xl font-light tracking-[0.015em] text-foreground">Your activity</h2>
            <span className="text-xs text-muted-foreground">What you've done lately</span>
          </div>

          {items.length === 0 && (
            <FindFirstEventPrompt text="Nothing here yet. Events you go to will show up here. Find your first event to get started." />
          )}

          <ol className="space-y-3">
            {items.map(h => {
              const co = h.coAttendeeIds
                .map(id => mockParticipants.find(p => p.id === id))
                .filter(Boolean)
                .slice(0, 4);
              // Which time this was: how many of the series they had been to by then.
              const nth = h.seriesId
                ? history.filter(x => x.seriesId === h.seriesId && x.date.getTime() <= h.date.getTime()).length
                : 0;
              const photoCount = photosFor(h.eventId).length;
              return (
                <li key={h.eventId} className="bg-card rounded-xl p-4 shadow-card flex items-start gap-4">
                  <div className="h-10 w-10 rounded-full bg-success/15 text-success flex items-center justify-center shrink-0">
                    <CheckCircle2 className="h-5 w-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setRecap(h)}
                        aria-label={`View recap and photos from ${h.title}`}
                        className="font-semibold text-foreground text-left hover:text-primary hover:underline underline-offset-2"
                      >
                        {h.title}
                      </button>
                      {nth > 1 && (
                        <span className="px-2 py-0.5 text-[11px] rounded-full bg-primary/10 text-primary font-medium">
                          {ordinal(nth)} time
                        </span>
                      )}
                      {photoCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setRecap(h)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded-full border border-border text-muted-foreground hover:text-primary hover:border-primary/40"
                        >
                          <Camera className="h-3 w-3" />
                          {photoCount} {photoCount === 1 ? 'photo' : 'photos'}
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {formatDistanceToNow(h.date, { addSuffix: true })} · {h.category}
                    </p>
                    {co.length > 0 && (
                      <div className="flex items-center gap-2 mt-2">
                        <div className="flex -space-x-2">
                          {co.map(p => (
                            <img key={p!.id} src={p!.avatar} alt={p!.name} className="w-6 h-6 rounded-full border-2 border-card object-cover" />
                          ))}
                        </div>
                        <span className="text-xs text-muted-foreground">
                          with {co.map(p => p!.name.split(' ')[0]).join(', ')}
                        </span>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      {recap && (
        <PastEventRecapDialog
          attendance={recap}
          open={!!recap}
          onOpenChange={(o) => !o && setRecap(null)}
        />
      )}
    </section>
  );
};

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export default ActivityFeed;
