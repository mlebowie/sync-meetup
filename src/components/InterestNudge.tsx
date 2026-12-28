import { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getUserProfile, isSampleProfile, saveUserProfile } from '@/lib/userProfile';
import { interestLabel } from '@/lib/feedFilters';
import { INTEREST_VIEW_EVENT, declineInterest, interestToOffer, markOffered } from '@/lib/interestNudge';

/**
 * "Add Dance to your interests?": offered when someone keeps looking at an interest they
 * didn't pick, so exploring the feed shapes what it shows by default.
 */
const InterestNudge = () => {
  const [offer, setOffer] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);

  const check = useCallback(() => {
    const profile = getUserProfile();
    if (!profile || isSampleProfile(profile)) return;
    const id = interestToOffer(profile.interests);
    if (!id) return;
    markOffered(id);
    setOffer(id);
  }, []);

  useEffect(() => {
    window.addEventListener(INTEREST_VIEW_EVENT, check);
    return () => window.removeEventListener(INTEREST_VIEW_EVENT, check);
  }, [check]);

  // The confirmation fades after a few seconds.
  useEffect(() => {
    if (!added) return;
    const t = window.setTimeout(() => setAdded(null), 4000);
    return () => window.clearTimeout(t);
  }, [added]);

  if (!offer && !added) return null;

  const add = () => {
    const profile = getUserProfile();
    if (profile && offer && !profile.interests.includes(offer)) {
      saveUserProfile({ ...profile, interests: [...profile.interests, offer] });
      window.dispatchEvent(new Event('sync:profile-changed'));
    }
    setAdded(offer);
    setOffer(null);
  };

  const notNow = () => {
    if (offer) declineInterest(offer);
    setOffer(null);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-md rounded-2xl border border-border bg-card p-4 shadow-lg lg:bottom-6 animate-fade-in"
    >
      {added ? (
        <p className="text-sm text-foreground">{interestLabel(added)} is now in your interests and your feed.</p>
      ) : (
        offer && (
          <>
            <button
              type="button"
              onClick={() => setOffer(null)}
              aria-label="Close"
              className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
            <p className="pr-6 text-base font-light tracking-[0.015em] text-foreground">
              Add {interestLabel(offer)} to your interests?
            </p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              You've been looking at {interestLabel(offer)} events. They'll show in your feed by default.
            </p>
            <div className="mt-3 flex items-center gap-4">
              <Button onClick={add} className="rounded-full px-5">
                Add {interestLabel(offer)}
              </Button>
              <button type="button" onClick={notNow} className="text-sm font-semibold text-primary-text hover:underline">
                Not now
              </button>
            </div>
          </>
        )
      )}
    </div>
  );
};

export default InterestNudge;
