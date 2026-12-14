import { useEffect, useState } from 'react';
import { Bell, Share } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useConnectionsDb } from '@/lib/connectionsDb';
import { enablePush, getPushState, pushPromptSnoozed, snoozePushPrompt, type PushState } from '@/lib/push';
import { cn } from '@/lib/utils';

interface Props {
  /** Why we're asking, in this moment's words. */
  reason?: string;
  className?: string;
}

/**
 * Asks to turn on notifications at a moment that makes the reason obvious (after check-in or
 * Attend). Shows nothing when push isn't possible here, is already on, was refused, or the member
 * tapped "Not now" in the last two weeks. On iPhone in a browser tab it explains Add to Home Screen.
 */
const PushPrompt = ({ reason = 'Get a nudge when it’s time to tag the people you met.', className }: Props) => {
  const db = useConnectionsDb();
  const { toast } = useToast();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(() => pushPromptSnoozed());

  useEffect(() => {
    let live = true;
    void getPushState().then((s) => live && setState(s));
    return () => {
      live = false;
    };
  }, []);

  if (!db.userId || hidden || !state || state === 'on' || state === 'denied' || state === 'unsupported') return null;

  const notNow = () => {
    snoozePushPrompt();
    setHidden(true);
  };

  const turnOn = async () => {
    setBusy(true);
    const { state: next, error } = await enablePush();
    setBusy(false);
    setState(next);
    if (next === 'on') toast({ title: 'Notifications on', description: 'We’ll only nudge you about your events and people.' });
    else if (error) toast({ title: 'Could not turn on notifications', description: error, variant: 'destructive' });
  };

  return (
    <section
      aria-label="Notifications"
      className={cn('flex flex-col gap-3 rounded-[20px] bg-white px-5 py-4 text-left shadow-card', className)}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#C1694F]/10 text-[#974B35]">
          <Bell className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">Turn on notifications</p>
          <p className="text-sm text-muted-foreground">{reason}</p>
          {state === 'ios-needs-install' && (
            <p className="mt-2 text-sm text-muted-foreground">
              On iPhone, first add SYNC to your Home Screen: tap <Share className="inline h-4 w-4 align-text-bottom" aria-label="Share" />{' '}
              then <span className="font-semibold text-foreground">Add to Home Screen</span>, and open SYNC from there.
            </p>
          )}
        </div>
      </div>
      <div className="flex items-center justify-end gap-4">
        <button type="button" onClick={notNow} className="min-h-11 px-2 text-sm font-semibold text-[#586A66]">
          Not now
        </button>
        {state === 'ask' && (
          <button
            type="button"
            onClick={turnOn}
            disabled={busy}
            className="min-h-11 rounded-full border border-[#974B35] bg-[#FCEBCA] px-5 text-sm font-bold text-[#974B35] disabled:opacity-40"
          >
            Turn on
          </button>
        )}
      </div>
    </section>
  );
};

export default PushPrompt;
