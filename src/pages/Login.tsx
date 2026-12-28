import GoogleIcon from '@/components/GoogleIcon';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { getUserProfile, saveUserProfile, getBackedUpProfile, UserProfile } from '@/lib/userProfile';
import { syncProfileWithAccount } from '@/lib/authProfile';
import { primaryCta, secondaryLink } from '@/lib/ctaStyles';
import { RESET_PASSWORD_REDIRECT } from '@/lib/passwordReset';
import syncWordmark from '@/assets/sync-wordmark-ruby.svg';
import { supabase } from '@/integrations/supabase/client';
import { takeReturnTo } from '@/lib/returnTo';

const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true';

const Login = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [socialBusy, setSocialBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // "Forgot password?": the card swaps to one email field that sends a reset link (/login?reset=1 opens it).
  const [searchParams] = useSearchParams();
  const [resetMode, setResetMode] = useState(() => searchParams.get('reset') === '1');
  const [resetState, setResetState] = useState<'idle' | 'sending' | 'sent'>('idle');

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const address = email.trim();
    if (!address) {
      toast({ title: 'Missing email', description: 'Enter the email address you log in with.' });
      return;
    }
    setResetState('sending');
    const { error } = DEMO_MODE
      ? { error: null }
      : await supabase.auth.resetPasswordForEmail(address, { redirectTo: RESET_PASSWORD_REDIRECT });
    if (error) {
      setResetState('idle');
      toast({ title: "Couldn't send the link", description: error.message, variant: 'destructive' });
      return;
    }
    setResetState('sent');
  };

  const leaveReset = () => {
    setResetMode(false);
    setResetState('idle');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      toast({ title: 'Missing details', description: 'Email and password are required.' });
      return;
    }
    setSubmitting(true);
    const { data, error } = DEMO_MODE
      ? { data: { user: null }, error: null }
      : await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setSubmitting(false);
      toast({ title: 'Log in failed', description: error.message, variant: 'destructive' });
      return;
    }

    let profile: UserProfile;
    if (!DEMO_MODE && data.user) {
      // Load the profile saved with the account (or rescue one from this device).
      profile = await syncProfileWithAccount(data.user);
    } else {
      const existing = getUserProfile() ?? getBackedUpProfile(email);
      if (!existing) {
        setSubmitting(false);
        // Demo profiles live on the device they were created on.
        toast({ title: 'No profile on this device yet', description: 'Create your profile to get started.' });
        navigate('/onboarding');
        return;
      }
      profile = existing;
      saveUserProfile(profile);
      window.dispatchEvent(new Event('sync:profile-changed'));
    }
    setSubmitting(false);
    toast({ title: `Welcome back, ${profile.firstName}!`, description: 'Your feed is ready.' });
    navigate(takeReturnTo() ?? '/', { replace: true });
  };

  // Google is the only social sign-in switched on in Supabase (Authentication, Providers).
  const continueWithGoogle = async () => {
    setSocialBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      });
      if (error) {
        toast({ title: 'Sign-in failed', description: error.message });
      }
      // On success the browser redirects to Google, then back to the app.
    } finally {
      setSocialBusy(false);
    }
  };

  // Buttons and fields share one shape: full width, 48px tall, fully rounded (like the Log in button).
  const fieldShape = 'h-12 w-full rounded-full';

  return (
    <main className="min-h-screen bg-[#FCFAF3]">
      <div className="mx-auto w-full max-w-md px-4 py-6 sm:px-6 sm:py-10">
        <header className="mb-10 flex justify-center">
          <Link
            to="/"
            aria-label="SYNC, return home"
            className="rounded-md p-1 hover:opacity-80 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <img src={syncWordmark} alt="" className="h-8 w-auto" />
          </Link>
        </header>

        <div className="mb-8 text-center">
          <h1 className="font-display text-[22px] leading-7 font-light tracking-[0.015em] text-foreground sm:text-4xl">
            {resetMode ? 'Reset your password' : 'Welcome back'}
          </h1>
          <p className="mt-3 text-sm text-muted-foreground">
            {resetMode
              ? "Enter your email and we'll send you a link to choose a new password."
              : 'Log in to pick up with your crew and upcoming events.'}
          </p>
        </div>

        {resetMode ? (
        <div className="bg-card rounded-2xl shadow-card p-5 sm:p-8 space-y-5">
          {resetState === 'sent' ? (
            <div className="space-y-5 text-center" role="status">
              <p className="text-base text-foreground">
                If there's an account for <span className="font-medium">{email.trim()}</span>, a reset link is on its way.
                It can take a few minutes, so check your spam folder too.
              </p>
              <Button type="button" className={primaryCta} onClick={leaveReset}>
                Back to log in
              </Button>
            </div>
          ) : (
            <form onSubmit={handleReset} className="space-y-5">
              <div>
                <Label htmlFor="reset-email">
                  Email address <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="reset-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  maxLength={120}
                  required
                  autoFocus
                  className={fieldShape + ' mt-1.5 px-5'}
                />
              </div>
              <Button type="submit" className={primaryCta} disabled={resetState === 'sending'}>
                {resetState === 'sending' ? 'Sending…' : 'Send reset link'}
              </Button>
              <button type="button" className={secondaryLink} onClick={leaveReset}>
                Back to log in
              </button>
            </form>
          )}
        </div>
        ) : (
        <div className="bg-card rounded-2xl shadow-card p-5 sm:p-8 space-y-5">
          {/* Social sign-in needs Supabase OAuth set up; hidden in demo mode. */}
          {!DEMO_MODE && (
            <>
            {/* The same size and shape as the Log in button. */}
            <Button
              type="button"
              variant="outline"
              className={fieldShape + ' text-base font-normal bg-transparent'}
              disabled={socialBusy}
              onClick={continueWithGoogle}
            >
              {socialBusy ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              ) : (
                <GoogleIcon />
              )}
              <span className="ml-2">Continue with Google</span>
            </Button>

            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              or continue with email
              <span className="h-px flex-1 bg-border" />
            </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <Label htmlFor="login-email">
                Email address <span className="text-destructive">*</span>
              </Label>
              <Input
                id="login-email"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                maxLength={120}
                required
                className={fieldShape + ' mt-1.5 px-5'}
              />
            </div>
            <div>
              <div className="flex items-baseline justify-between gap-3">
                <Label htmlFor="login-password">
                  Password <span className="text-destructive">*</span>
                </Label>
                <button
                  type="button"
                  onClick={() => setResetMode(true)}
                  className="rounded text-sm font-medium text-primary-text hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Forgot password?
                </button>
              </div>
              <Input
                id="login-password"
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                className={fieldShape + ' mt-1.5 px-5'}
              />
            </div>
            <Button type="submit" className={primaryCta} disabled={submitting}>
              {submitting ? 'Logging in…' : 'Log in'}
            </Button>
            <p className="text-sm text-muted-foreground text-center">
              New here?{' '}
              <Link to="/onboarding" className="text-primary font-medium hover:underline">
                Create an account
              </Link>
            </p>
          </form>
        </div>
        )}
      </div>
    </main>
  );
};

export default Login;