import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { primaryCta } from '@/lib/ctaStyles';
import syncWordmark from '@/assets/sync-wordmark-ruby.svg';
import { supabase } from '@/integrations/supabase/client';

type Stage = 'working' | 'done' | 'invalid';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * "Stop reminder emails" from the link in a reminder or connection email, and "Stop weekly emails"
 * (?list=weekly) from the Monday email. No sign-in needed.
 */
const Unsubscribe = () => {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const weekly = params.get('list') === 'weekly';
  const [stage, setStage] = useState<Stage>('working');

  useEffect(() => {
    if (!UUID.test(token)) {
      setStage('invalid');
      return;
    }
    supabase.rpc(weekly ? 'unsubscribe_weekly_email' : 'unsubscribe_tag_reminders', { p_token: token }).then(({ data, error }) =>
      setStage(!error && data ? 'done' : 'invalid'),
    );
  }, [token, weekly]);

  return (
    <main className="min-h-screen bg-[#FCFAF3]">
      <div className="mx-auto w-full max-w-md px-4 py-6 sm:px-6 sm:py-10 text-center">
        <header className="mb-10 flex justify-center">
          <Link to="/" aria-label="SYNC, return home" className="rounded-md p-1 hover:opacity-80 transition-opacity">
            <img src={syncWordmark} alt="" className="h-8 w-auto" />
          </Link>
        </header>
        {stage === 'working' ? (
          <div className="flex justify-center py-6" role="status" aria-label="Updating your email settings">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-muted-foreground border-t-transparent" />
          </div>
        ) : (
          <>
            <h1 className="font-display text-[22px] leading-7 font-light tracking-[0.015em] text-foreground sm:text-4xl">
              {stage !== 'done' ? 'Link not working' : weekly ? 'Weekly emails are off' : 'Reminder emails are off'}
            </h1>
            <p className="mt-3 text-sm text-muted-foreground">
              {stage !== 'done'
                ? `You can turn ${weekly ? 'weekly' : 'reminder'} emails off in your profile instead.`
                : weekly
                  ? "We won't send you the weekly email any more. You can turn it back on in your profile."
                  : "We won't send you reminder or connection emails any more. You can turn them back on in your profile."}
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

export default Unsubscribe;
