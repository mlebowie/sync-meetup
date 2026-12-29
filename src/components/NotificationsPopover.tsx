import { useMemo, useState, useSyncExternalStore } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import {
  AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle,
  AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
} from '@/components/ui/alert-dialog';
import { Bell, UserPlus, Tag, Star, Ticket, MessageCircle, MessageSquareText, Mail } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useActivityHistory } from '@/context/ActivityHistoryContext';
import { useSocial } from '@/context/SocialContext';
import { reachOutDaysLeft } from '@/lib/connectionPrompts';
import { useAttending } from '@/context/AttendingContext';
import { useToast } from '@/hooks/use-toast';
import { dismissedTagReminders, findPerson, isDbId, timeLeftLabel, useConnectionsDb } from '@/lib/connectionsDb';
import { useEvents } from '@/context/EventsContext';
import PostEventReflectionDialog from './PostEventReflectionDialog';
import { Event } from '@/types/event';
import { format, formatDistanceToNow } from 'date-fns';
import { declineEventInvites, useEventInvitesDb } from '@/lib/eventInvitesDb';
import { namesSummary } from '@/lib/invites';
import { getTestRecaps, subscribeTestRecaps } from '@/lib/testMode';

type NotifType = 'follow' | 'reflect' | 'rate' | 'waitlist' | 'plan' | 'message' | 'invite';
interface Notif {
  id: string;
  type: NotifType;
  title: string;
  body: string;
  when: Date;
  read: boolean;
  eventId?: string;
  participantId?: string;
}

const iconFor = (t: NotifType) => {
  const cls = 'h-4 w-4';
  switch (t) {
    case 'follow': return <UserPlus className={cls} />;
    case 'reflect': return <Tag className={cls} />;
    case 'rate': return <Star className={cls} />;
    case 'waitlist': return <Ticket className={cls} />;
    case 'plan': return <MessageCircle className={cls} />;
    case 'invite': return <Mail className={cls} />;
    case 'message': return <MessageSquareText className={cls} />;
  }
};

const tint: Record<NotifType, string> = {
  follow: 'bg-primary/10 text-primary',
  reflect: 'bg-accent/10 text-accent-strong',
  rate: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  waitlist: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  plan: 'bg-primary/10 text-primary-text',
  message: 'bg-primary/10 text-primary-text',
  invite: 'bg-primary/10 text-primary-text',
};

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Colours for the bell button and its unread badge, so they read on the header's background. */
  triggerClassName?: string;
  badgeClassName?: string;
}

const NotificationsPopover = ({
  open,
  onOpenChange,
  triggerClassName = '',
  badgeClassName = 'bg-accent text-accent-foreground',
}: Props) => {
  const { allEvents: mockEvents } = useEvents();
  const { attending, setAttending } = useAttending();
  const { toast } = useToast();
  const [reflectEvent, setReflectEvent] = useState<Event | null>(null);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [waitlistStep, setWaitlistStep] = useState<0 | 1 | 2>(0);
  const [waitlistEvent, setWaitlistEvent] = useState<Event | null>(null);

  // New connections you haven't written to yet: a reminder to make plans within the week.
  const navigate = useNavigate();
  const { tags, connectionIds } = useActivityHistory();
  const { dms, currentUser } = useSocial();
  const db = useConnectionsDb();
  const planReminders = useMemo<Notif[]>(() => {
    const out: Notif[] = [];
    connectionIds.forEach(id => {
      if ((dms[id]?.messages ?? []).some(m => m.authorId === currentUser.id)) return;
      // A real chat that has started (its messages load only when opened).
      if (db.connections.get(id)?.lastMessageAt) return;
      const tag = tags
        .filter(t => t.participantId === id)
        .sort((a, b) => new Date(b.taggedAt).getTime() - new Date(a.taggedAt).getTime())[0];
      const person = findPerson(id);
      if (!tag || !person) return;
      const daysLeft = reachOutDaysLeft(tag.taggedAt);
      if (daysLeft < 1) return;
      out.push({
        id: `plan-${id}-${tag.eventId}`,
        type: 'plan',
        title: `Make plans with ${person.name.split(' ')[0]}`,
        body: `You met at ${tag.eventTitle}. ${daysLeft > 1 ? `${daysLeft} days left` : 'Last day'} to reach out this week.`,
        when: new Date(tag.taggedAt),
        read: false,
        participantId: id,
      });
    });
    return out;
  }, [connectionIds, tags, dms, currentUser.id, db.people, db.connections]);

  // Unread messages from connections: one line per chat, never what the message says.
  const messageNotifs = useMemo<Notif[]>(() => {
    const out: Notif[] = [];
    db.connections.forEach(c => {
      if (!c.unread || !c.lastMessageAt) return;
      const person = findPerson(c.otherId);
      const first = person?.name.split(' ')[0] || 'A connection';
      out.push({
        // The time is part of the id, so a newer message shows again after this one was cleared.
        id: `message-${c.otherId}-${c.lastMessageAt.getTime()}`,
        type: 'message',
        title: `${first} sent you a message`,
        body: 'Tap to read and reply.',
        when: c.lastMessageAt,
        read: false,
        participantId: c.otherId,
      });
    });
    return out;
  }, [db.connections, db.people]);

  // Invites from your connections. They stay until you register, answer or the event is over.
  const invitesDb = useEventInvitesDb();
  const inviteNotifs = useMemo<Notif[]>(
    () =>
      invitesDb.received.flatMap(i => {
        const ev = invitesDb.events.get(i.eventId) ?? mockEvents.find(e => e.id === i.eventId);
        if (!ev || attending.has(i.eventId)) return [];
        const names = namesSummary(i.inviterIds.map(id => findPerson(id)?.name ?? 'A connection'));
        return [{
          id: `invite-${i.eventId}-${i.at.getTime()}`,
          type: 'invite' as const,
          title: `${names} invited you to ${ev.title}`,
          body: `${format(ev.date, 'EEE d MMM')}${ev.time ? `, ${ev.time}` : ''}`,
          when: i.at,
          read: false,
          eventId: i.eventId,
        }];
      }),
    [invitesDb.received, invitesDb.events, mockEvents, attending],
  );

  const answerInvite = async (n: Notif, answer: 'see' | 'decline') => {
    if (!n.eventId) return;
    if (answer === 'see') {
      onOpenChange(false);
      navigate(`/?event=${encodeURIComponent(n.eventId)}`); // register or get tickets there
      return;
    }
    if (!(await declineEventInvites(n.eventId))) {
      toast({ title: "Your answer didn't save", description: 'Please try again in a moment.', variant: 'destructive' });
    }
  };

  // Test mode: "How was it?" notifications that arrive 10 seconds after registering (src/lib/testMode.ts).
  const testRecapList = useSyncExternalStore(subscribeTestRecaps, getTestRecaps);
  const testRecaps = useMemo<Notif[]>(
    () =>
      testRecapList.flatMap(r => {
        const ev = mockEvents.find(e => e.id === r.eventId);
        return ev
          ? [{
              id: `test-recap-${r.eventId}-${r.at}`,
              type: 'reflect' as const,
              title: `How was ${ev.title}?`,
              body: 'Rate it and tag who you clicked with.',
              when: new Date(r.at),
              read: false,
              eventId: r.eventId,
            }]
          : [];
      }),
    [testRecapList, mockEvents],
  );

  const notifications = useMemo<Notif[]>(() => {
    const now = Date.now();
    const list: Notif[] = [];
    // The most recent event the user actually registered for and that has happened.
    // (Live events of signed-in members are handled from the database below.)
    const attendedPast = mockEvents
      .filter(e => attending.has(e.id) && new Date(e.date).getTime() < now && !(db.userId && isDbId(e.id)))
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];

    // Signed-in members: each live event you registered for, while its 72 hours of tagging are open.
    const dbReflect: Notif[] = db.toTag.flatMap(t => {
      // Already tagged someone from this event: nothing left to ask.
      if (db.signals.some(x => x.eventId === t.eventId) || dismissedTagReminders().includes(t.eventId)) return [];
      const ev = db.events.get(t.eventId) ?? mockEvents.find(e => e.id === t.eventId);
      if (!ev) return [];
      return [{
        id: `reflect-${t.eventId}`,
        type: 'reflect' as const,
        title: `Who did you click with at ${ev.title}?`,
        body: `Tag up to 3 people. ${timeLeftLabel(t.closesAt, now)}.`,
        when: t.endedAt,
        read: false,
        eventId: t.eventId,
      }];
    });

    // Test-mode recaps always show.
    const tests = [...inviteNotifs, ...messageNotifs, ...testRecaps, ...planReminders, ...dbReflect].filter(n => !dismissed.has(n.id));

    // No notifications until the member has registered for and attended an event.
    if (!attendedPast) return tests.sort((a, b) => b.when.getTime() - a.when.getTime());

    // Post-event tag and rate, for the latest real event the member registered for and attended.
    const pastEvent = attendedPast;
    if (pastEvent) {
      list.push({
        id: `reflect-${pastEvent.id}`,
        type: 'reflect',
        title: `Who did you click with at ${pastEvent.title}?`,
        body: 'Tag 1–3 people to follow up with',
        when: new Date(now - 2 * 60 * 60 * 1000),
        read: false,
        eventId: pastEvent.id,
      });
      list.push({
        id: `rate-${pastEvent.id}`,
        type: 'rate',
        title: `Rate ${pastEvent.title}`,
        body: 'How was the vibe? Your review helps the crew.',
        when: new Date(now - 3 * 60 * 60 * 1000),
        read: false,
        eventId: pastEvent.id,
      });
    }

    return [...tests, ...list.filter(n => !dismissed.has(n.id))]
      .sort((a, b) => b.when.getTime() - a.when.getTime());
    // mockEvents is a dependency so notifications point at live events once they load.
  }, [attending, dismissed, mockEvents, testRecaps, planReminders, messageNotifs, inviteNotifs, db.toTag, db.events, db.userId, db.signals]);

  const unread = notifications.length;

  const handleClick = (n: Notif) => {
    if ((n.type === 'plan' || n.type === 'message') && n.participantId) {
      // Open the chat with them (the home page opens messages from ?messages=1&with=<id>).
      setDismissed(prev => new Set(prev).add(n.id));
      onOpenChange(false);
      navigate(`/?messages=1&with=${encodeURIComponent(n.participantId)}`);
      return;
    }
    if (n.type === 'reflect') {
      const ev = (n.eventId && db.events.get(n.eventId)) || mockEvents.find(e => e.id === n.eventId);
      if (ev) setReflectEvent(ev);
      setDismissed(prev => new Set(prev).add(n.id));
      onOpenChange(false);
      return;
    }
    if (n.type === 'waitlist') {
      const ev = mockEvents.find(e => e.id === n.eventId);
      if (ev) {
        setWaitlistEvent(ev);
        setWaitlistStep(1);
        onOpenChange(false);
      }
      return;
    }
    setDismissed(prev => new Set(prev).add(n.id));
  };

  const confirmWaitlist = () => {
    if (!waitlistEvent) return;
    setAttending(waitlistEvent.id, true);
    setDismissed(prev => new Set(prev).add(`waitlist-${waitlistEvent.id}`));
    toast({
      title: "You're in. See you there.",
      description: `Locked in for "${waitlistEvent.title}".`,
    });
    setWaitlistStep(0);
    setWaitlistEvent(null);
  };


  return (
    <>
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" className={`relative ${triggerClassName}`} aria-label="Notifications">
            <Bell className="h-5 w-5" />
            {unread > 0 && (
              <span className={`absolute -top-0.5 -right-0.5 h-4 w-4 rounded-full text-[10px] font-bold flex items-center justify-center ${badgeClassName}`}>
                {unread}
              </span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" collisionPadding={8} className="w-[min(360px,calc(100vw-16px))] p-0">
          <div className="flex items-center justify-between px-4 py-3 border-b">
            <h3 className="font-semibold text-sm">Notifications</h3>
            {notifications.length > 0 && (
              <button
                className="text-xs text-muted-foreground hover:text-foreground"
                onClick={() => setDismissed(prev => {
                  const n = new Set(prev);
                  notifications.forEach(x => n.add(x.id));
                  return n;
                })}
              >
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-[420px] overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="px-4 py-10 text-center text-sm text-muted-foreground">
                {attending.size === 0
                  ? 'Nothing here yet. After an event you registered for, this is where you rate it and tag the people you met.'
                  : 'You’re all caught up 🎉'}
              </div>
            ) : notifications.map(n => n.type === 'invite' ? (
              <div key={n.id} className="flex gap-3 px-4 py-3 border-b border-border/50 last:border-0">
                <span className={`h-8 w-8 shrink-0 rounded-full flex items-center justify-center ${tint[n.type]}`}>
                  {iconFor(n.type)}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground line-clamp-3">{n.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{n.body}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button size="sm" className="min-h-11" onClick={() => void answerInvite(n, 'see')}>See event</Button>
                    <Button size="sm" variant="outline" className="min-h-11" onClick={() => void answerInvite(n, 'decline')}>Not this time</Button>
                  </div>
                </div>
              </div>
            ) : (
              <button
                key={n.id}
                onClick={() => handleClick(n)}
                className="w-full text-left flex gap-3 px-4 py-3 hover:bg-secondary/60 border-b border-border/50 last:border-0 transition"
              >
                <span className={`h-8 w-8 shrink-0 rounded-full flex items-center justify-center ${tint[n.type]}`}>
                  {iconFor(n.type)}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground line-clamp-2">{n.title}</p>
                  <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{n.body}</p>
                  <p className="text-[10px] text-muted-foreground mt-1">
                    {formatDistanceToNow(n.when, { addSuffix: true })}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </PopoverContent>
      </Popover>

      <PostEventReflectionDialog
        event={reflectEvent}
        open={!!reflectEvent}
        onOpenChange={(o) => !o && setReflectEvent(null)}
      />

      {/* Step 1: intent check */}
      <AlertDialog open={waitlistStep === 1} onOpenChange={(o) => !o && setWaitlistStep(0)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Claim your spot?</AlertDialogTitle>
            <AlertDialogDescription>
              A spot just opened for <span className="font-medium text-foreground">{waitlistEvent?.title}</span>. Do you want to register?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" onClick={() => { setWaitlistStep(0); setWaitlistEvent(null); }}>Not now</Button>
            <Button onClick={() => setWaitlistStep(2)}>Yes, continue</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Step 2: final confirmation */}
      <AlertDialog open={waitlistStep === 2} onOpenChange={(o) => !o && setWaitlistStep(0)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm registration</AlertDialogTitle>
            <AlertDialogDescription>
              You're committing to show up for <span className="font-medium text-foreground">{waitlistEvent?.title}</span>. The group is counting on you, and cancellations affect your reliability score.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" onClick={() => setWaitlistStep(1)}>Back</Button>
            <Button onClick={confirmWaitlist}>Confirm &amp; register</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default NotificationsPopover;
