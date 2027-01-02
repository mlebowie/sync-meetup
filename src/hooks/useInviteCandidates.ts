import { useMemo } from 'react';
import { Event } from '@/types/event';
import { mockParticipants } from '@/data/mockData';
import { useConnectionsDb } from '@/lib/connectionsDb';
import { useActivityHistory } from '@/context/ActivityHistoryContext';
import { useInvites } from '@/context/InvitesContext';
import { buildInviteCandidates } from '@/lib/invites';

/** Mutual connections the user can invite to `event`, most-met first. */
export function useInviteCandidates(event: Event | null) {
  const { isConnected, crossedPathsWith } = useActivityHistory();
  const { getInvited } = useInvites();
  const db = useConnectionsDb();
  const invited = event ? getInvited(event.id) : [];

  return useMemo(() => {
    if (!event) return [];
    return buildInviteCandidates({
      // Your real connections, plus sample people in admin test mode.
      people: [...[...db.connections.keys()].flatMap(id => db.people.get(id) ?? []), ...mockParticipants],
      isConnection: id => db.connections.has(id) || isConnected(id),
      sharedEvents: crossedPathsWith,
      goingIds: event.participants.map(p => p.id),
      invitedIds: invited,
    });
    // `invited` is a fresh array each render; key on its contents.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event, isConnected, crossedPathsWith, db.connections, db.people, invited.join(',')]);
}
