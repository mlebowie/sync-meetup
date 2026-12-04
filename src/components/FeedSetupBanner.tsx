import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { X } from 'lucide-react';
import { ONBOARDING_INTERESTS } from '@/lib/userProfile';
import {
  START_FILTER_TOUR_EVENT,
  clearAutoStartTour,
  getFilterTourState,
  setFilterTourState,
  shouldAutoStartTour,
  startFilterTour,
} from '@/lib/filterTour';

/** How long the banner is shown on its own before the tour starts after onboarding. */
export const AUTO_TOUR_DELAY_MS = 2500;

interface Props {
  interests: string[];
}

const FeedSetupBanner = ({ interests }: Props) => {
  const [dismissed, setDismissed] = useState(() => getFilterTourState() !== 'unseen');

  // The tour hides the banner whenever it starts.
  useEffect(() => {
    const hide = () => setDismissed(true);
    window.addEventListener(START_FILTER_TOUR_EVENT, hide);
    return () => window.removeEventListener(START_FILTER_TOUR_EVENT, hide);
  }, []);

  // Straight after onboarding: open the feed at the top so this banner is seen first,
  // then start the tour on its own. "Show me" starts it sooner; "Got it" skips it.
  useEffect(() => {
    if (dismissed || !shouldAutoStartTour()) return;
    window.scrollTo({ top: 0 });
    const t = window.setTimeout(() => {
      clearAutoStartTour();
      startFilterTour();
    }, AUTO_TOUR_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [dismissed]);

  if (dismissed) return null;

  const labels = interests
    .map(id => ONBOARDING_INTERESTS.find(i => i.id === id)?.label)
    .filter(Boolean)
    .slice(0, 4)
    .join(', ');

  const close = () => {
    clearAutoStartTour();
    setFilterTourState('skipped');
    setDismissed(true);
  };

  return (
    <section className="py-6">
      <div className="container px-4 md:px-6">
        <div className="max-w-5xl mx-auto relative bg-gradient-to-r from-primary/10 to-accent/10 border border-primary/20 rounded-2xl p-5 pr-10">
          <button
            onClick={close}
            className="absolute top-4 right-4 text-muted-foreground hover:text-foreground"
            aria-label="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
          <h3 className="text-lg font-light tracking-[0.015em] text-foreground">
            Your feed is set to: {labels || 'your interests'}
          </h3>
          <p className="text-sm text-muted-foreground mt-0.5">
            View events listed by your interests and filter through different preferences.
          </p>
          <div className="flex flex-wrap gap-2 mt-4">
            <Button
              onClick={() => {
                clearAutoStartTour();
                startFilterTour();
              }}
            >
              Show me
            </Button>
            <Button variant="ghost" onClick={close}>
              Got it
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
};

export default FeedSetupBanner;
