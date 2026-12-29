import { Participant } from '@/types/event';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useSocial } from '@/context/SocialContext';
import { useActivityHistory } from '@/context/ActivityHistoryContext';
import { useConnectionsDb } from '@/lib/connectionsDb';
import { MapPin, Check, UserPlus, MessageCircle, Repeat, Trophy, Users, Calendar } from 'lucide-react';

import { useToast } from '@/hooks/use-toast';
import { useEffect, useState } from 'react';
import { format, formatDistanceToNow } from 'date-fns';
import AttendedEventsMap from './AttendedEventsMap';
import { visibleSocialLinks } from '@/lib/socialLinks';
import SocialLinkIcons from './SocialLinkIcons';
import RemoveConnectionDialog from './RemoveConnectionDialog';
import { isDbId, loadConnectionInterests } from '@/lib/connectionsDb';
import { visibleInterests } from '@/lib/userProfile';


interface Props {
  participant: Participant | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenDM?: (participantId: string) => void;
}

const ParticipantProfileDialog = ({ participant, open, onOpenChange, onOpenDM }: Props) => {
  const { currentUser } = useSocial();
  const { crossedPathsWith, isConnected } = useActivityHistory();
  const [removeOpen, setRemoveOpen] = useState(false);
  const { userId } = useConnectionsDb();

  // What your connection picked, for connections only.
  const id = participant?.id;
  const connected = !!id && isConnected(id);
  const [picked, setPicked] = useState<{ id: string; interests: string[] } | null>(null);
  useEffect(() => {
    if (!open || !id || !connected || !isDbId(id)) return;
    let current = true;
    loadConnectionInterests(id).then(interests => current && setPicked({ id, interests }));
    return () => { current = false; };
  }, [open, id, connected]);

  if (!participant) return null;
  // Your own card: the signed-in account (or the sample user in admin test mode).
  const isMe = participant.id === currentUser.id || (!!userId && participant.id === userId);
  // The one relationship: a connection (both tagged each other after the same event). No one-way following.
  const mutual = connected;
  const interests = mutual
    ? visibleInterests(isDbId(participant.id) ? (picked?.id === participant.id ? picked.interests : []) : participant.interests ?? [])
    : [];
  // Past events you've both been to: from the database for real members, sample history otherwise.
  const crossed = participant.sharedEvents ?? crossedPathsWith(participant.id);
  // Social links show to connections only, with no hint to anyone else.
  const { shown: links } = visibleSocialLinks(participant.social, {
    isSelf: isMe,
    isConnection: mutual,
  });
  const hasLinks = Boolean(links.instagram || links.linkedin || links.whatsapp);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="sr-only">{participant.name}'s activity</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col items-center text-center">
          <img
            src={participant.avatar}
            alt={participant.name}
            referrerPolicy="no-referrer"
            className="w-24 h-24 rounded-full object-cover border-4 border-card shadow-card -mt-2"
          />
          <h3 className="mt-4 text-xl font-display">{participant.name}</h3>
          {participant.neighborhood && (
            <div className="flex items-center gap-1 text-sm text-muted-foreground mt-1">
              <MapPin className="h-3.5 w-3.5" />
              <span>{participant.neighborhood}</span>
            </div>
          )}
          {hasLinks && <SocialLinkIcons links={links} className="mt-3 gap-3" />}
          {interests.length > 0 && (
            <ul aria-label={`${participant.name}'s interests`} className="mt-4 flex flex-wrap justify-center gap-1.5">
              {interests.map(i => (
                <li key={i.id} className="px-2.5 py-1 text-xs rounded-full bg-primary/10 text-primary font-medium">
                  {i.icon} {i.label}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* On your own card there's no one to cross paths with: just your count. */}
        <div className={isMe ? 'grid grid-cols-1 gap-3 mt-5' : 'grid grid-cols-2 gap-3 mt-5'}>
          <div className="bg-secondary/40 rounded-xl p-3 text-center">
            <div className="text-2xl font-bold text-foreground">{participant.totalAttended ?? 0}</div>
            <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Events attended</div>
          </div>
          {!isMe && (
            <div className="bg-primary/10 rounded-xl p-3 text-center">
              <div className="text-2xl font-bold text-primary">{crossed}×</div>
              <div className="text-[11px] uppercase tracking-wide text-muted-foreground">You've crossed paths</div>
            </div>
          )}
        </div>

        {/* Last attended event card */}
        {(() => {
          const recent = [...(participant.recentHistory ?? [])].sort((a, b) => b.date.getTime() - a.date.getTime());
          const last = recent[0];
          if (!last) return null;
          const timesAtSeries = last.seriesId
            ? recent.filter(r => r.seriesId === last.seriesId).length
            : 0;
          return (
            <div className="mt-5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" /> Last attended
              </h4>
              <div className="rounded-xl border border-border bg-card p-3 shadow-card">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-foreground truncate">{last.title}</div>
                    {last.location && (
                      <div className="flex items-center gap-1 text-xs text-muted-foreground mt-0.5">
                        <MapPin className="h-3 w-3" />
                        <span className="truncate">{last.location}</span>
                      </div>
                    )}
                    <div className="text-xs text-muted-foreground mt-0.5">
                      {format(last.date, 'EEE, MMM d')} · {formatDistanceToNow(last.date, { addSuffix: true })}
                    </div>
                  </div>
                  {last.seriesId && timesAtSeries > 1 && (
                    <span className="shrink-0 px-2 py-0.5 text-[11px] rounded-full bg-primary/10 text-primary font-medium flex items-center gap-1">
                      <Repeat className="h-3 w-3" /> {timesAtSeries}× attended
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {participant.recurringSeries && participant.recurringSeries.length > 0 && (
          <div className="mt-5">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 flex items-center gap-1">
              <Repeat className="h-3.5 w-3.5" /> Shows up to
            </h4>
            <ul className="space-y-1.5">
              {participant.recurringSeries.map(s => (
                <li key={s} className="text-sm text-foreground flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {participant.recentHistory && participant.recentHistory.length > 0 ? (
          <div className="mt-5">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 flex items-center gap-1">
              <Trophy className="h-3.5 w-3.5" /> Recent history
            </h4>
            <ul className="space-y-2">
              {[...participant.recentHistory]
                .sort((a, b) => b.date.getTime() - a.date.getTime())
                .slice(0, 5)
                .map(h => (
                  <li key={h.eventId} className="rounded-lg bg-secondary/40 px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-foreground truncate">{h.title}</span>
                      <span className="text-[11px] text-muted-foreground shrink-0">{format(h.date, 'MMM d')}</span>
                    </div>
                    <div className="flex items-center gap-3 mt-1 text-[11px] text-muted-foreground flex-wrap">
                      {h.location && (
                        <span className="flex items-center gap-1 truncate">
                          <MapPin className="h-3 w-3" /> {h.location}
                        </span>
                      )}
                      {h.attendeeCount != null && (
                        <span className="flex items-center gap-1">
                          <Users className="h-3 w-3" /> {h.attendeeCount} attended
                        </span>
                      )}
                    </div>
                  </li>
                ))}
            </ul>
          </div>
        ) : participant.pastEvents && participant.pastEvents.length > 0 && (
          <div className="mt-4">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 flex items-center gap-1">
              <Trophy className="h-3.5 w-3.5" /> Recent history
            </h4>
            <div className="flex flex-wrap gap-1.5">
              {participant.pastEvents.slice(0, 6).map(e => (
                <span key={e} className="px-2 py-0.5 text-xs rounded-md bg-secondary text-secondary-foreground">{e}</span>
              ))}
            </div>
          </div>
        )}

        {/* Map of attended locations with time filters */}
        {participant.recentHistory && participant.recentHistory.length > 0 && (
          <AttendedEventsMap history={participant.recentHistory} />
        )}


        {!isMe && mutual && onOpenDM && (
          <div className="flex mt-6">
            <Button className="flex-1" onClick={() => { onOpenChange(false); onOpenDM(participant.id); }}>
              Message
            </Button>
          </div>
        )}

        {/* For connections that didn't go well. Real members only (sample people have no database row). */}
        {!isMe && mutual && isDbId(participant.id) && (
          <div className="mt-6 text-center">
            <button
              type="button"
              onClick={() => setRemoveOpen(true)}
              className="text-sm text-muted-foreground underline underline-offset-4 hover:text-destructive"
            >
              Remove connection
            </button>
          </div>
        )}
      </DialogContent>
      <RemoveConnectionDialog
        personId={participant.id}
        firstName={participant.name.split(' ')[0]}
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        onRemoved={() => onOpenChange(false)}
      />
    </Dialog>
  );
};

export default ParticipantProfileDialog;
