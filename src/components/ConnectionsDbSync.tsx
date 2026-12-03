import { useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { startConnectionsDb } from '@/lib/connectionsDb';

/** Loads the signed-in member's attendance, tags, connections and chats from the database. */
const ConnectionsDbSync = () => {
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => startConnectionsDb(data.session?.user.id ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      void startConnectionsDb(session?.user.id ?? null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);
  return null;
};

export default ConnectionsDbSync;
