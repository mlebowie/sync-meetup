import { Event } from '@/types/event';
import { eventDayLabel } from '@/lib/eventDay';
import { startTime24 } from '@/lib/startTime';
import { Calendar06, Clock01, Marker02 } from './icons/StratisIcons';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface Props {
  event: Event;
  /** Every upcoming date of the series, soonest first. */
  dates: Event[];
  /** "Weekly", "Every 2 weeks", "Monthly", or null when the pattern isn't known. */
  pattern: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Opened from the frequency pill on a card: every upcoming date of a repeating event. */
const SeriesDatesDialog = ({ event, dates, pattern, open, onOpenChange }: Props) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-w-md" onClick={e => e.stopPropagation()}>
      <DialogHeader>
        <DialogTitle className="text-left leading-snug">{event.title}</DialogTitle>
        <DialogDescription className="text-left">
          {pattern ? `${pattern}. ` : ''}
          {dates.length === 1 ? 'One upcoming date.' : `${dates.length} upcoming dates.`}
        </DialogDescription>
      </DialogHeader>
      <ul className="flex flex-col divide-y divide-border">
        {dates.map((d, i) => {
          const venueDiffers = d.location !== dates[0].location;
          return (
            <li key={d.id} className="flex flex-col gap-1 py-3 text-sm font-semibold text-sage-deep">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  <Calendar06 className="h-4 w-4 shrink-0 text-primary-text" />
                  {eventDayLabel(d)}
                  {i === 0 && (
                    <span className="ml-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary-text">Next</span>
                  )}
                </span>
                <span className="flex items-center gap-2">
                  <Clock01 className="h-4 w-4 shrink-0 text-primary-text" />
                  {startTime24(d.time)}
                </span>
              </div>
              {(i === 0 || venueDiffers) && (
                <span className="flex items-center gap-2 min-w-0 font-medium">
                  <Marker02 className="h-4 w-4 shrink-0 text-primary-text" />
                  <span className="truncate">{d.location}</span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </DialogContent>
  </Dialog>
);

export default SeriesDatesDialog;
