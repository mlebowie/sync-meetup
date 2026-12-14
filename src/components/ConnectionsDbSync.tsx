import { useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { startConnectionsDb } from '@/lib/connectionsDb';
import { startNotificationsDb } from '@/lib/notificationsDb';
import { registerServiceWorker, resyncPush } from '@/lib/push';

/**
 * Loads the signed-in member's attendance, tags, connections, chats and notifications from the
 * database, and keeps this device's push subscription saved for whoever is signed in.
 */
const ConnectionsDbSync = () => {
  useEffect(() => {
    void registerServiceWorker();
    let pushSyncedFor: string | null = null;
    const start = (userId: string | null) => {
      void startConnectionsDb(userId);
      void startNotificationsDb(userId);
      // Once per sign-in, not on every token refresh.
      if (userId && userId !== pushSyncedFor) void resyncPush();
      pushSyncedFor = userId;
    };
    supabase.auth.getSession().then(({ data }) => start(data.session?.user.id ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      start(session?.user.id ?? null);
    });
    // The service worker saw the browser replace the subscription: save the new one.
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'sync-push-resubscribe') void resyncPush();
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => {
      sub.subscription.unsubscribe();
      navigator.serviceWorker?.removeEventListener('message', onMessage);
    };
  }, []);
  return null;
};

export default ConnectionsDbSync;
