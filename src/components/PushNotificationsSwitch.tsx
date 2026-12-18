import { useEffect, useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { PushState, pushState, turnOffPush, turnOnPush } from '@/lib/push';
import { isIos } from '@/lib/install';
import OpenInBrowserButton from './OpenInBrowserButton';

const HINT: Record<PushState, string> = {
  on: 'After an event, a notification on this device to rate it and tag the people you met.',
  off: 'After an event, a notification on this device to rate it and tag the people you met.',
  blocked: 'Notifications are blocked for SYNC in this browser. Allow them in your browser settings, then come back.',
  'add-to-home-screen':
    'On iPhone, add SYNC to your Home Screen first: tap Share, then Add to Home Screen. Open SYNC from there and turn this on.',
  unsupported: "This browser can't show notifications from SYNC.",
  'in-app': '',
};

/** Profile setting: push notifications on this device. */
const PushNotificationsSwitch = () => {
  const { toast } = useToast();
  const [signedIn, setSignedIn] = useState(false);
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (cancelled || !data.session) return;
      setSignedIn(true);
      const s = await pushState().catch(() => 'unsupported' as const);
      if (!cancelled) setState(s);
    })();
    return () => { cancelled = true; };
  }, []);

  if (!signedIn || state === null) return null;

  const change = async (next: boolean) => {
    setBusy(true);
    try {
      setState(next ? await turnOnPush() : await turnOffPush());
    } catch {
      toast({ title: "Couldn't turn on notifications", description: 'Please try again in a moment.', variant: 'destructive' });
      setState(await pushState().catch(() => 'off' as const));
    } finally {
      setBusy(false);
    }
  };

  const canToggle = state === 'on' || state === 'off';

  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <Label htmlFor="push-notifications" className="text-sm font-medium text-foreground">Notifications on this device</Label>
        <p id="push-notifications-hint" className="mt-0.5 text-sm text-muted-foreground">{state === 'in-app'
            ? `You're in another app's browser, which can't show notifications. Open SYNC in ${isIos() ? 'Safari, add it to your Home Screen' : 'Chrome'} and turn this on there.`
            : HINT[state]}</p>
        {state === 'in-app' && (
          <div className="mt-2 flex">
            <OpenInBrowserButton inline className="inline-flex items-center gap-1.5 min-h-9 rounded-full border border-primary-text px-3.5 text-sm font-medium text-primary-text hover:bg-primary-text/5" />
          </div>
        )}
      </div>
      <Switch
        id="push-notifications"
        checked={state === 'on'}
        disabled={!canToggle || busy}
        onCheckedChange={change}
        aria-describedby="push-notifications-hint"
        className="mt-0.5 shrink-0"
      />
    </div>
  );
};

export default PushNotificationsSwitch;
