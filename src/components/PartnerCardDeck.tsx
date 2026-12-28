import { ReactNode, useEffect, useRef, useState } from 'react';

interface Props {
  host: ReactNode;
  /** Their events, soonest first, laid over the host card one by one while swiping left. */
  events: ReactNode[];
  /** Slides straight on to their next event (from "View upcoming dates"). */
  startAtEvents?: boolean;
}

/** Width of the previous card's edge left showing, so there is visibly a card to go back to. */
const EDGE = 20;
const GAP = 8;
/** Page scroll that counts as moving down to read, not a small wobble. */
const READING = 12;

/**
 * A partner on a phone: the host card comes first, flush left, with their next event showing at the
 * right edge. Once someone scrolls down the page to read the host card, that event nudges to the left twice.
 * Swiping left lays it over the host card.
 *
 * It scrolls natively: every card is sticky, so it stops at the left and the next one slides over it.
 */
const PartnerCardDeck = ({ host, events, startAtEvents = false }: Props) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [reading, setReading] = useState(false);
  const [swiped, setSwiped] = useState(false);
  const cards = [host, ...events];
  const labels = ['Show about the host', ...events.map((_, i) => `Show event ${i + 1}`)];

  useEffect(() => {
    if (reading) return;
    // Where the current scroll down began: any move up starts it again.
    let from = window.scrollY;
    let last = from;
    const onPageScroll = () => {
      const y = window.scrollY;
      if (y < last) from = y;
      last = y;
      const box = trackRef.current?.getBoundingClientRect();
      if (!box || y - from < READING) return;
      const middle = box.top + box.height / 2;
      if (middle > 0 && middle < window.innerHeight) setReading(true);
    };
    window.addEventListener('scroll', onPageScroll, { passive: true });
    return () => window.removeEventListener('scroll', onPageScroll);
  }, [reading]);

  /** Scroll position where card i is on top. */
  const positionOf = (i: number) => {
    const card = trackRef.current?.querySelector<HTMLElement>('[data-card]');
    return i === 0 || !card ? 0 : i * (card.offsetWidth + GAP) - EDGE;
  };

  const goTo = (i: number) =>
    trackRef.current?.scrollTo?.({
      left: positionOf(i),
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });

  useEffect(() => {
    if (startAtEvents) goTo(1);
    // Only when the partner is opened; swiping is up to the person after that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onScroll = () => {
    const left = trackRef.current?.scrollLeft ?? 0;
    if (left > 0) setSwiped(true);
    let nearest = 0;
    cards.forEach((_, i) => {
      if (Math.abs(positionOf(i) - left) < Math.abs(positionOf(nearest) - left)) nearest = i;
    });
    setIndex(nearest);
  };

  // Page margins (32px) and the edge that stays visible.
  const width = 'calc(100vw - 52px)';

  return (
    <div>
      <div
        ref={trackRef}
        onScroll={onScroll}
        className="-mr-4 overflow-x-auto overscroll-x-contain snap-x snap-mandatory pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className="relative flex w-max pr-4" style={{ gap: GAP }}>
          {cards.map((card, i) => (
            <div
              key={i}
              data-card
              className={`sticky shrink-0 rounded-2xl ${i > 0 ? 'bg-background' : ''} ${
                i === 1 && reading && !swiped ? 'animate-swipe-nudge motion-reduce:animate-none' : ''
              }`}
              style={{ width, left: i === 0 ? 0 : EDGE, zIndex: i }}
            >
              {/* Only the card on top can be used; a tap on a neighbour's edge brings it forward. */}
              <div className="h-full" {...(i === index ? {} : { inert: '' })}>
                {card}
              </div>
              {i !== index && (
                <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => goTo(i)} className="absolute inset-0" />
              )}
            </div>
          ))}
          {/* Snap points: sticky cards can't mark their own place. */}
          {cards.map((_, i) => (
            <span
              key={`snap-${i}`}
              aria-hidden="true"
              className="pointer-events-none absolute top-0 h-px w-px snap-start"
              style={{ left: i === 0 ? 0 : `calc(${i} * (100vw - 52px + ${GAP}px) - ${EDGE}px)` }}
            />
          ))}
        </div>
      </div>
      <div className="flex justify-center">
        {cards.map((_, i) => (
          <button
            key={i}
            type="button"
            aria-label={labels[i]}
            aria-current={i === index || undefined}
            onClick={() => goTo(i)}
            className="flex h-8 min-w-6 items-center justify-center px-1"
          >
            <span className={`block h-2 rounded-full transition-all ${i === index ? 'w-5 bg-sage-deep' : 'w-2 bg-sage'}`} />
          </button>
        ))}
      </div>
    </div>
  );
};

export default PartnerCardDeck;
