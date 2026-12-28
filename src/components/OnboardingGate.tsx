import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { getUserProfile } from '@/lib/userProfile';
import { getPendingIntent } from '@/lib/pendingIntent';
import { peekReturnTo } from '@/lib/returnTo';
import { needsOnboarding } from '@/lib/onboarding';

/**
 * Google sign-in always lands on the home page. A new member who arrives there without interests or
 * privacy consent is sent to /onboarding to finish. Renders nothing.
 */
const OnboardingGate = () => {
  const { pathname } = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (pathname !== '/') return;
    let cancelled = false;
    const check = async () => {
      // On the way to a live check-in, or finishing sign-up for an event: those have their own steps.
      if (peekReturnTo() || getPendingIntent()) return;
      const { data } = await supabase.auth.getSession();
      if (!cancelled && needsOnboarding(data.session?.user, getUserProfile())) navigate('/onboarding', { replace: true });
    };
    void check();
    // The profile loads just after sign-in.
    window.addEventListener('sync:profile-changed', check);
    return () => {
      cancelled = true;
      window.removeEventListener('sync:profile-changed', check);
    };
  }, [pathname, navigate]);

  return null;
};

export default OnboardingGate;
