import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { peekReturnTo } from '@/lib/returnTo';
import { needsOnboarding } from '@/lib/onboarding';
import { getUserProfile } from '@/lib/userProfile';
import { fetchPendingCheckinOnboarding, isCheckinOnboardingSnoozed } from '@/lib/checkinOnboarding';

// Asked once per page load: the tour is for the first visit after the event, not every navigation.
let checked = false;

/**
 * Someone who joined SYNC at a live check-in, opening the home page after that event has ended,
 * is taken to the short post-event tour (/welcome). Renders nothing.
 */
const CheckinOnboardingGate = () => {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (checked || location.pathname !== '/') return;
    // Still on the way back to a live check-in page: let that finish first.
    if (peekReturnTo() || isCheckinOnboardingSnoozed()) return;
    let cancelled = false;
    supabase.auth.getSession().then(async ({ data }) => {
      if (cancelled || !data.session || checked) return;
      // Interests, age and consent come first (OnboardingGate); the tour follows on the next visit home.
      if (needsOnboarding(data.session.user, getUserProfile() ?? { interests: [] })) return;
      checked = true;
      const pending = await fetchPendingCheckinOnboarding();
      if (!cancelled && pending && window.location.pathname === '/') navigate('/welcome', { replace: true });
    });
    return () => {
      cancelled = true;
    };
  }, [location.pathname, navigate]);

  return null;
};

export default CheckinOnboardingGate;
