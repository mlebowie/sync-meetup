import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { primaryCta } from '@/lib/ctaStyles';
import syncWordmark from '@/assets/sync-wordmark-ruby.svg';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { checkDeletionLink, confirmAccountDeletion, wipeLocalSyncData } from '@/lib/deleteAccount';

type Stage = 'checking' | 'ask' | 'deleting' | 'deleted' | 'invalid';

const TOKEN = /^[0-9a-f]{64}$/i;

/** Second confirmation, from the link in the email. No sign-in needed: the link says who. */
const DeleteAccount = () => {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [stage, setStage] = useState<Stage>('checking');
  const [firstName, setFirstName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!TOKEN.test(token)) {
      setStage('invalid');
      return;
    }
    checkDeletionLink(token).then(r => {
      setFirstName(r.firstName);
      setStage(r.valid ? 'ask' : 'invalid');
    });
  }, [token]);

  const confirm = async () => {
    setStage('deleting');
    setError(null);
    const r = await confirmAccountDeletion(token);
    if (!r.deleted) {
      setError(r.error ?? 'Something went wrong. Please try again.');
      setStage('ask');
      return;
    }
    // The account is gone: sign this browser out and forget everything SYNC kept here.
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    wipeLocalSyncData();
    window.dispatchEvent(new Event('sync:profile-changed'));
    setStage('deleted');
  };

  const name = (firstName ?? '').trim();

  return (
    <main className="min-h-screen bg-[#FCFAF3]">
      <div className="mx-auto w-full max-w-md px-4 py-6 sm:px-6 sm:py-10 text-center">
        <header className="mb-10 flex justify-center">
          <Link to="/" aria-label="SYNC, return home" className="rounded-md p-1 hover:opacity-80 transition-opacity">
            <img src={syncWordmark} alt="" className="h-8 w-auto" />
          </Link>
        </header>

        {stage === 'checking' && (
          <div className="flex justify-center py-6" role="status" aria-label="Checking your link">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-muted-foreground border-t-transparent" />
          </div>
        )}

        {(stage === 'ask' || stage === 'deleting') && (
          <>
            <h1 className="font-display text-[22px] leading-7 font-light tracking-[0.015em] text-foreground sm:text-4xl">
              {name ? `${name}, delete your account?` : 'Delete your account?'}
            </h1>
            <p className="mt-3 text-sm text-muted-foreground">
              Your profile, connections and chats, tags and the events you registered for will be deleted for good.
              This can't be undone.
            </p>
            {error && <p className="mt-4 text-sm text-destructive">{error}</p>}
            <Button
              type="button"
              onClick={confirm}
              disabled={stage === 'deleting'}
              className={cn(primaryCta, 'mt-8 bg-destructive text-destructive-foreground hover:bg-destructive/90')}
            >
              {stage === 'deleting' ? 'Deleting…' : 'Delete my account permanently'}
            </Button>
            <Link to="/profile" className="mt-4 inline-block text-sm text-muted-foreground underline underline-offset-4">
              Keep my account
            </Link>
          </>
        )}

        {stage === 'deleted' && (
          <>
            <h1 className="font-display text-[22px] leading-7 font-light tracking-[0.015em] text-foreground sm:text-4xl">
              Your account is deleted
            </h1>
            <p className="mt-3 text-sm text-muted-foreground">
              Thank you for being part of SYNC. You're welcome back any time.
            </p>
            <Link to="/" className={primaryCta + ' mt-8 inline-flex items-center justify-center'}>
              Go to SYNC
            </Link>
          </>
        )}

        {stage === 'invalid' && (
          <>
            <h1 className="font-display text-[22px] leading-7 font-light tracking-[0.015em] text-foreground sm:text-4xl">
              Link not working
            </h1>
            <p className="mt-3 text-sm text-muted-foreground">
              This link has expired or was already used. You can ask for a new one from your profile.
            </p>
            <Link to="/profile" className={primaryCta + ' mt-8 inline-flex items-center justify-center'}>
              Go to your profile
            </Link>
          </>
        )}
      </div>
    </main>
  );
};

export default DeleteAccount;
