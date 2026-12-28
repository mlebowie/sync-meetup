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

type SocialProvider = 'google' | 'apple' | 'microsoft';

const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
    <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z" />
  </svg>
);

const AppleIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
    <path d="M17.05 12.54c-.03-2.84 2.32-4.2 2.42-4.27-1.32-1.93-3.37-2.19-4.1-2.22-1.74-.18-3.41 1.03-4.29 1.03-.89 0-2.25-1-3.7-.97-1.9.03-3.66 1.11-4.64 2.81-1.98 3.44-.51 8.53 1.42 11.32.94 1.37 2.06 2.9 3.54 2.84 1.42-.06 1.95-.92 3.67-.92 1.71 0 2.2.92 3.7.89 1.53-.03 2.5-1.39 3.43-2.77 1.08-1.58 1.53-3.11 1.55-3.19-.03-.02-2.97-1.14-3-4.52zM14.32 3.83c.78-.94 1.3-2.25 1.16-3.55-.1.04-2.17.44-3.84 2.18-.76.79-1.42 2.07-1.24 3.29.13.13.18.16 1.23.12 1.1-.04 2.14-.8 2.69-2.04z" />
  </svg>
);

const MicrosoftIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
    <rect x="2" y="2" width="9.5" height="9.5" fill="#F25022" />
    <rect x="12.5" y="2" width="9.5" height="9.5" fill="#7FBA00" />
    <rect x="2" y="12.5" width="9.5" height="9.5" fill="#00A4EF" />
    <rect x="12.5" y="12.5" width="9.5" height="9.5" fill="#FFB900" />
  </svg>
);

const SOCIAL_BUTTONS: { provider: SocialProvider; label: string; Icon: () => JSX.Element }[] = [
  { provider: 'google', label: 'Google', Icon: GoogleIcon },
  { provider: 'apple', label: 'Apple', Icon: AppleIcon },
  { provider: 'microsoft', label: 'Microsoft', Icon: MicrosoftIcon },
];

const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true';

const Login = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [socialBusy, setSocialBusy] = useState<SocialProvider | null>(null);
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

  const handleSocial = async (provider: SocialProvider) => {
    setSocialBusy(provider);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: provider === 'microsoft' ? 'azure' : provider,
        options: { redirectTo: window.location.origin },
      });
      if (error) {
        toast({ title: 'Sign-in failed', description: error.message });
      }
      // On success the browser redirects to the provider, then back to the app.
    } finally {
      setSocialBusy(null);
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
            {/* One per line, the same size and shape as the Log in button, so they fit the card at any width. */}
            <div className="flex flex-col gap-3">
              {SOCIAL_BUTTONS.map(({ provider, label, Icon }) => (
                <Button
                  key={provider}
                  type="button"
                  variant="outline"
                  className={fieldShape + ' text-base font-normal bg-transparent'}
                  disabled={socialBusy !== null}
                  onClick={() => handleSocial(provider)}
                >
                  {socialBusy === provider ? (
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                  ) : (
                    <Icon />
                  )}
                  <span className="ml-2">Continue with {label}</span>
                </Button>
              ))}
            </div>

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