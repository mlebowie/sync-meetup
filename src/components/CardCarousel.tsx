import { ReactNode, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface Props {
  children: ReactNode;
  /** Arrows on desktop: only when there is more than one card to scroll to. */
  arrows: boolean;
  /** Leaves out the back arrow at the start, where it would cover a host card's text. */
  hideBackAtStart?: boolean;
}

const arrow =
  'hidden md:flex absolute top-1/2 -translate-y-1/2 h-9 w-9 rounded-full bg-card border border-border shadow-card items-center justify-center text-foreground hover:bg-muted transition-colors';

/** Horizontal snap-scrolling row with arrow controls. */
const CardCarousel = ({ children, arrows, hideBackAtStart = false }: Props) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [atStart, setAtStart] = useState(true);

  const scrollBy = (dir: 1 | -1) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(el.clientWidth * 0.8, 280), behavior: 'smooth' });
  };

  return (
    <div className="relative">
      <div
        ref={trackRef}
        onScroll={e => setAtStart(e.currentTarget.scrollLeft < 8)}
        className="flex gap-6 overflow-x-auto snap-x snap-mandatory pb-2 -mx-1 px-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>

      {arrows && (
        <>
          {!(hideBackAtStart && atStart) && (
            <button type="button" onClick={() => scrollBy(-1)} aria-label="Scroll left" className={`${arrow} left-1 xl:-left-4`}>
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}
          <button type="button" onClick={() => scrollBy(1)} aria-label="Scroll right" className={`${arrow} right-1 xl:-right-4`}>
            <ChevronRight className="h-4 w-4" />
          </button>
        </>
      )}
    </div>
  );
};

export default CardCarousel;
