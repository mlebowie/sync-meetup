import { ReactNode } from 'react';
import { Event, Participant } from '@/types/event';
import EventCard from './EventCard';
import CardCarousel from './CardCarousel';

interface Props {
  events: Event[];
  onAttend: (id: string) => void;
  onParticipantClick?: (p: Participant) => void;
  onOpenGroupChat?: (e: Event) => void;
  guest?: boolean;
  /** A first item that isn't an event (the partner's host card), wider than a card on desktop. */
  leading?: ReactNode;
}

/** Horizontal snap-scrolling row of event cards with arrow controls. */
const EventCarousel = ({ events, onAttend, onParticipantClick, onOpenGroupChat, guest = false, leading }: Props) => {
  if (events.length === 0 && !leading) return null;

  return (
    <CardCarousel arrows={events.length > 1} hideBackAtStart={!!leading}>
      {leading && (
        <div className={`snap-start shrink-0 ${events.length ? 'w-[85%]' : 'w-full'} sm:w-[48%] scroll-mt-24`}>{leading}</div>
      )}
      {events.map(e => (
        <div
          key={e.id}
          id={`event-${e.id}`}
          className="snap-start shrink-0 w-[85%] sm:w-[48%] lg:w-[31.5%] scroll-mt-24"
        >
          <EventCard
            event={e}
            fillHeight={!!leading}
            onAttend={onAttend}
            onParticipantClick={onParticipantClick}
            onOpenGroupChat={onOpenGroupChat}
            guest={guest}
          />
        </div>
      ))}
    </CardCarousel>
  );
};

export default EventCarousel;
