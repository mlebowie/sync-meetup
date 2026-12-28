import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { primaryCta, secondaryLink } from '@/lib/ctaStyles';
import { MIN_PASSWORD_LENGTH, newPasswordProblem, recoveryLinkError } from '@/lib/passwordReset';
import syncWordmark from '@/assets/sync-wordmark-ruby.svg';
import { supabase } from '@/integrations/supabase/client';

type Stage = 'checking' | 'ready' | 'invalid' | 'done';

/**
 * Where the reset email lands (https://sync-meetup.app/reset-password). Supabase signs the person in from
 * the link, then they choose a new password here. Same layout as the log-in screen.
 */
const ResetPassword = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [stage, setStage] = useState<Stage>('checking');
  const [linkProblem, setLinkProblem] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [formProblem, setFormProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const problem = recoveryLinkError(window.location.hash, window.location.search);
    if (problem) {
      setLinkProblem(problem);
      setStage('invalid');
      return;
    }

    let settled = false;
    const ready = () => {
      if (settled) return;
      settled = true;
      setStage('ready');
      // Take the one-time tokens out of the address bar once they've been used.
      if (window.location.hash || window.location.search) {
        window.history.replaceState(null, '', window.location.pathname);
      }
    };

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && session)) ready();
    });

    // getSession waits until Supabase has read the link, so no session here means the link didn't work.
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) ready();
      else if (!settled) {
        settled = true;
        setLinkProblem('Open the link from your email again, or ask for a new one.');
        setStage('invalid');
      }
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = newPasswordProblem(password, confirm);
    setFormProblem(problem);
    if (problem) return;
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (error) {
      toast({ title: "Couldn't update your password", description: error.message, variant: 'destructive' });
      return;
    }
    setPassword('');
    setConfirm('');
    setStage('done');
  };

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
            {stage === 'done' ? 'Password updated' : stage === 'invalid' ? 'Link not working' : 'Choose a new password'}
          </h1>
          <p className="mt-3 text-sm text-muted-foreground">
            {stage === 'done'
              ? "You're logged in. Use your new password next time."
              : stage === 'invalid'
                ? linkProblem
                : `Use at least ${MIN_PASSWORD_LENGTH} characters.`}
          </p>
        </div>

        <div className="bg-card rounded-2xl shadow-card p-5 sm:p-8 space-y-5">
          {stage === 'checking' && (
            <div className="flex justify-center py-6" role="status" aria-label="Checking your link">
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-muted-foreground border-t-transparent" />
            </div>
          )}

          {stage === 'invalid' && (
            <div className="space-y-2">
              <Button type="button" className={primaryCta} onClick={() => navigate('/login?reset=1')}>
                Send a new link
              </Button>
              <Link to="/login" className={secondaryLink + ' justify-center'}>
                Back to log in
              </Link>
            </div>
          )}

          {stage === 'ready' && (
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              <div>
                <Label htmlFor="new-password">
                  New password <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  minLength={MIN_PASSWORD_LENGTH}
                  required
                  autoFocus
                  aria-describedby={formProblem ? 'new-password-problem' : undefined}
                  className={fieldShape + ' mt-1.5 px-5'}
                />
              </div>
              <div>
                <Label htmlFor="confirm-password">
                  Type it again <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={e => setConfirm(e.target.value)}
                  required
                  aria-describedby={formProblem ? 'new-password-problem' : undefined}
                  className={fieldShape + ' mt-1.5 px-5'}
                />
                {formProblem && (
                  <p id="new-password-problem" className="mt-2 px-5 text-sm text-destructive">{formProblem}</p>
                )}
              </div>
              <Button type="submit" className={primaryCta} disabled={saving}>
                {saving ? 'Saving…' : 'Save new password'}
              </Button>
            </form>
          )}

          {stage === 'done' && (
            <Button type="button" className={primaryCta} onClick={() => navigate('/', { replace: true })}>
              Continue to SYNC
            </Button>
          )}
        </div>
      </div>
    </main>
  );
};

export default ResetPassword;
