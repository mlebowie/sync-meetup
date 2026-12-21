import { ReactNode, useLayoutEffect, useRef, useState } from 'react';

interface Props {
  /** The partner's next event: lies under the host card. */
  first: ReactNode;
  host: ReactNode;
  /** Their other events, laid over the host card one by one while swiping left. */
  rest?: ReactNode[];
}

/** Width of the edge left showing, so there is visibly a card underneath. */
const EDGE = 20;
const GAP = 8;

/**
 * A partner on a phone: the host card covers their event. Swiping right slides it away and shows
 * the event; swiping left brings it back, then lays any further events on top.
 *
 * It scrolls natively: every card is sticky, so it stops at the left and the next one slides over it.
 */
const PartnerCardDeck = ({ first, host, rest = [] }: Props) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(1);
  const cards = [first, host, ...rest];
  const labels = ['Show their event', 'Show about the host', ...rest.map((_, i) => `Show event ${i + 2}`)];

  /** Scroll position where card i is on top. */
  const positionOf = (i: number) => {
    const card = trackRef.current?.querySelector<HTMLElement>('[data-card]');
    return i === 0 || !card ? 0 : i * (card.offsetWidth + GAP) - EDGE;
  };

  // Open on the host card.
  useLayoutEffect(() => {
    const el = trackRef.current;
    if (el) el.scrollLeft = positionOf(1);
  }, []);

  const goTo = (i: number) =>
    trackRef.current?.scrollTo({
      left: positionOf(i),
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });

  const onScroll = () => {
    const left = trackRef.current?.scrollLeft ?? 0;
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
              className={`sticky shrink-0 rounded-2xl ${i > 1 ? 'bg-background' : ''}`}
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
