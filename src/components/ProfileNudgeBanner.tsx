import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getUserProfile } from '@/lib/userProfile';
import { dismissProfileNudge, fetchProfileNudgeDue, missingDetails, missingDetailsLabel } from '@/lib/checkinOnboarding';

/**
 * "Finish your profile", on Home for people who joined at a live check-in and have seen the
 * post-event tour but still have no photo, nationality or neighbourhood. Shows on every visit and
 * device until the details are filled in or they close it (migration 20261223150000).
 */
const ProfileNudgeBanner = () => {
  const [due, setDue] = useState(false);
  const [missing, setMissing] = useState(() => missingDetails(getUserProfile() ?? {}));

  useEffect(() => {
    let cancelled = false;
    void fetchProfileNudgeDue().then((d) => !cancelled && setDue(d));
    const onChange = () => setMissing(missingDetails(getUserProfile() ?? {}));
    window.addEventListener('sync:profile-changed', onChange);
    return () => {
      cancelled = true;
      window.removeEventListener('sync:profile-changed', onChange);
    };
  }, []);

  const label = missingDetailsLabel(missing);
  if (!due || !label) return null;

  const close = () => {
    setDue(false);
    void dismissProfileNudge();
  };

  const why = missing.neighborhood
    ? 'so we can show you events nearby and people can recognise you.'
    : 'so people you meet at events can recognise you.';

  return (
    <section className="py-6" aria-labelledby="profile-nudge-title">
      <div className="container px-4 md:px-6">
        <div className="max-w-5xl mx-auto relative bg-gradient-to-r from-primary/10 to-accent/10 border border-primary/20 rounded-2xl p-5 pr-12">
          <button
            type="button"
            onClick={close}
            className="absolute top-2 right-2 flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-foreground"
            aria-label="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
          <h3 id="profile-nudge-title" className="text-lg font-light tracking-[0.015em] text-foreground">
            Add your {label}
          </h3>
          <p className="text-sm text-muted-foreground mt-0.5">It takes a minute, {why}</p>
          <div className="flex flex-wrap gap-2 mt-4">
            <Button asChild>
              <Link to="/welcome?step=details">Finish profile</Link>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
};

export default ProfileNudgeBanner;
