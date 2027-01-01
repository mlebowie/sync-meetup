import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { primaryCta, secondaryLink } from '@/lib/ctaStyles';
import syncWordmark from '@/assets/sync-wordmark-ruby.svg';
import { supabase } from '@/integrations/supabase/client';

type Stage = 'working' | 'done' | 'invalid';
type List = 'reminders' | 'weekly' | 'all';

const LISTS = {
  reminders: {
    rpc: 'unsubscribe_tag_reminders',
    title: 'Reminder emails are off',
    text: "We won't send you reminder or connection emails any more. You can turn them back on in your profile.",
    invalid: 'You can turn reminder emails off in your profile instead.',
  },
  weekly: {
    rpc: 'unsubscribe_weekly_email',
    title: 'Weekly emails are off',
    text: "We won't send you the weekly email any more. You can turn it back on in your profile.",
    invalid: 'You can turn weekly emails off in your profile instead.',
  },
  all: {
    rpc: 'unsubscribe_all_emails',
    title: 'All SYNC emails are off',
    text: "We won't send you reminders, connection emails or the weekly email any more. We'll only email you about your account, such as a password reset. You can turn emails back on in your profile.",
    invalid: 'You can turn emails off in your profile instead.',
  },
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * "Stop reminder emails" from the link in a reminder or connection email, and "Stop weekly emails"
 * (?list=weekly) from the Monday email, and "Unsubscribe" (?list=all) from the welcome email.
 * Welcome emails sent before January 2027 have the reminder link, so that page also offers to stop
 * everything. No sign-in needed.
 */
const Unsubscribe = () => {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const asked = params.get('list');
  const [list, setList] = useState<List>(asked === 'weekly' || asked === 'all' ? asked : 'reminders');
  const [stage, setStage] = useState<Stage>('working');

  useEffect(() => {
    if (!UUID.test(token)) {
      setStage('invalid');
      return;
    }
    setStage('working');
    supabase.rpc(LISTS[list].rpc, { p_token: token }).then(({ data, error }) =>
      setStage(!error && data ? 'done' : 'invalid'),
    );
  }, [token, list]);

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
              {stage === 'done' ? LISTS[list].title : 'Link not working'}
            </h1>
            <p className="mt-3 text-sm text-muted-foreground" role="status">
              {stage === 'done' ? LISTS[list].text : LISTS[list].invalid}
            </p>
            <Link to="/profile" className={primaryCta + ' mt-8 inline-flex items-center justify-center'}>
              Go to your profile
            </Link>
            {stage === 'done' && list === 'reminders' && (
              <button type="button" onClick={() => setList('all')} className={secondaryLink}>
                Stop all SYNC emails
              </button>
            )}
          </>
        )}
      </div>
    </main>
  );
};

export default Unsubscribe;
