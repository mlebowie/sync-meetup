import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { peekReturnTo, takeReturnTo } from '@/lib/returnTo';

/**
 * Someone who started on a live check-in page and came back to the home page signed in (after Google
 * log-in or the email confirmation link) is sent back to that page to finish checking in.
 */
const ReturnToRedirect = () => {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (location.pathname !== '/' || !peekReturnTo()) return;
    let cancelled = false;
    const go = (signedIn: boolean) => {
      if (cancelled || !signedIn) return;
      const path = takeReturnTo();
      if (path) navigate(path, { replace: true });
    };
    supabase.auth.getSession().then(({ data }) => go(!!data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => go(!!session));
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [location.pathname, navigate]);

  return null;
};

export default ReturnToRedirect;
