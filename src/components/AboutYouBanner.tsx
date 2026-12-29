import { useState } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getUserProfile } from '@/lib/userProfile';
import { getFilterTourState } from '@/lib/filterTour';
import { ABOUT_YOU_PATH, hasAboutYouReminder, missingAboutYou, setAboutYouReminder } from '@/lib/onboarding';

interface Props {
  /** The "Your feed is set to" banner still has its turn: one banner at a time. */
  feedBannerPossible: boolean;
}

/** On Home for every member with profile details missing, until they're filled in or it's closed. */
const AboutYouBanner = ({ feedBannerPossible }: Props) => {
  const [open, setOpen] = useState(
    () => hasAboutYouReminder() && !(feedBannerPossible && getFilterTourState() === 'unseen'),
  );
  const profile = getUserProfile();
  const missing = profile ? missingAboutYou(profile) : '';
  if (!open || !missing) return null;

  return (
    <section className="py-6" aria-labelledby="about-you-title">
      <div className="container px-4 md:px-6">
        <div className="relative mx-auto flex max-w-5xl flex-col gap-4 rounded-2xl bg-event-card p-5 pr-14 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={() => { setAboutYouReminder(false); setOpen(false); }}
            className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-foreground"
            aria-label="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
          <div>
            <h3 id="about-you-title" className="text-lg font-light tracking-[0.015em] text-foreground">Finish your profile</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Add your {missing}, so we can pick the right events and people you meet can recognise you.
            </p>
          </div>
          <Button asChild className="h-12 shrink-0 self-start rounded-full px-6 text-base font-normal sm:self-auto">
            <Link to={ABOUT_YOU_PATH}>Add details</Link>
          </Button>
        </div>
      </div>
    </section>
  );
};

export default AboutYouBanner;
