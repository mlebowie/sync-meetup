import { useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { startConnectionsDb } from '@/lib/connectionsDb';
import { startEventChats } from '@/lib/eventChatsDb';
import { startEventInvites } from '@/lib/eventInvitesDb';

const start = (userId: string | null) => {
  void startConnectionsDb(userId);
  startEventChats(userId);
  startEventInvites(userId);
};

/** Loads the signed-in member's attendance, tags, connections, chats and invites from the database. */
const ConnectionsDbSync = () => {
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => start(data.session?.user.id ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      start(session?.user.id ?? null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);
  return null;
};

export default ConnectionsDbSync;
