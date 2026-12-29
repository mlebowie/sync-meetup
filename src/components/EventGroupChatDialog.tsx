import { useState, useEffect, useRef, useMemo } from 'react';
import { Event, Participant } from '@/types/event';
import { seedGroupChat, getIcebreaker } from '@/lib/groupChatSeed';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { initials } from '@/lib/invites';
import { Input } from '@/components/ui/input';
import { useSocial } from '@/context/SocialContext';
import { findPerson, isDbId } from '@/lib/connectionsDb';
import { loadEventChat, openEventChat, useEventChatsDb } from '@/lib/eventChatsDb';
import { Send, Sparkles, Image as ImageIcon, Clock, AlarmClock } from 'lucide-react';
import { format, differenceInHours, formatDistanceToNowStrict } from 'date-fns';
import ParticipantProfileDialog from './ParticipantProfileDialog';

const CHAT_LIFETIME_HOURS = 48;
/** An event with no end time counts as 3 hours long, as in the database. */
const UNKNOWN_END_HOURS = 3;
const HOUR = 60 * 60 * 1000;
const notifiedExpiry = new Set<string>();

interface Props {
  event: Event | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}


const memes = [
  'https://images.unsplash.com/photo-1543466835-00a7907e9de1?w=400&h=300&fit=crop',
  'https://images.unsplash.com/photo-1583337130417-3346a1be7dee?w=400&h=300&fit=crop',
  'https://images.unsplash.com/photo-1517423440428-a5a00ad493e8?w=400&h=300&fit=crop',
];

const EventGroupChatDialog = ({ event, open, onOpenChange }: Props) => {
  const { groupChats, sendGroupMessage, ensureGroupChat, currentUser } = useSocial();
  const [draft, setDraft] = useState('');
  const [profileParticipant, setProfileParticipant] = useState<Participant | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => new Date());

  const eventChats = useEventChatsDb();
  // A live event's chat is shared by everyone registered; the database says when it closes.
  const shared = !!event && isDbId(event.id);
  const closesAt = event ? eventChats.chats.get(event.id)?.closesAt : undefined;
  const status = shared && event ? eventChats.status[event.id] ?? 'loading' : 'ready';
  const [sending, setSending] = useState(false);

  const icebreaker = event ? getIcebreaker(event) : '';

  const expiresAt = useMemo(
    () => closesAt ?? (event ? new Date((event.endDate?.getTime() ?? event.date.getTime() + UNKNOWN_END_HOURS * HOUR) + CHAT_LIFETIME_HOURS * HOUR) : null),
    [event, closesAt]
  );
  const hoursRemaining = expiresAt ? differenceInHours(expiresAt, now) : 0;
  const eventEnded = expiresAt ? now.getTime() >= expiresAt.getTime() - CHAT_LIFETIME_HOURS * HOUR : false;
  const isExpired = expiresAt ? now.getTime() >= expiresAt.getTime() : false;
  const inFinal24h = eventEnded && !isExpired && hoursRemaining <= 24;

  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, [open]);

  // Fire one-time "expires in 24h" notification when entering the final-day window
  useEffect(() => {
    if (!event || !inFinal24h) return;
    if (notifiedExpiry.has(event.id)) return;
    notifiedExpiry.add(event.id);
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification('Chat expires in 24 hours', {
          body: `${event.title}: swap socials or start a Crew before it disappears.`,
        });
      } catch { /* ignore */ }
    }
  }, [event, inFinal24h]);

  useEffect(() => {
    if (!event || !open) return;
    ensureGroupChat(event.id, seedGroupChat(event));
  }, [event, open, ensureGroupChat]);

  const sharedId = open && shared && event ? event.id : null;
  useEffect(() => (sharedId ? openEventChat(sharedId) : undefined), [sharedId]);
  useEffect(() => setDraft(''), [event?.id]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [event, groupChats]);

  if (!event) return null;
  const messages = groupChats[event.id]?.messages || [];
  const hostName = event.organizer?.name || 'The host';

  const send = async (content: string, type: 'text' | 'meme') => {
    setSending(true);
    const sent = await sendGroupMessage(event.id, content, type);
    setSending(false);
    return sent;
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const content = draft.trim();
    if (!content || sending) return;
    // Kept in the box until it has sent.
    if (await send(content, 'text')) setDraft(prev => (prev.trim() === content ? '' : prev));
  };

  const sendMeme = () => {
    const url = memes[Math.floor(Math.random() * memes.length)];
    void send(url, 'meme');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg p-0 gap-0 flex flex-col h-[600px]">
        <DialogHeader className="p-4 border-b">
          <DialogTitle className="text-base font-display">{event.title}</DialogTitle>
          <DialogDescription className="text-xs">
            Group chat{event.currentParticipants > 0 ? ` · ${event.currentParticipants} attendees` : ''} · {format(event.date, 'MMM d')}
            <span className="block mt-1 text-muted-foreground">
              This chat disappears <span className="font-semibold text-foreground">48 hours</span> after the event takes place.
            </span>
          </DialogDescription>
        </DialogHeader>

        {eventEnded && !isExpired && !inFinal24h && (
          <div className="px-4 py-2 border-b flex items-center gap-2 text-xs text-muted-foreground bg-muted/40">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span>Group chat expires in {formatDistanceToNowStrict(expiresAt!)}</span>
          </div>
        )}
        {inFinal24h && (
          <div className="px-4 py-2.5 border-b flex items-start gap-2 text-sm bg-accent/10 text-accent-foreground border-accent/30">
            <AlarmClock className="h-4 w-4 mt-0.5 shrink-0 text-accent-strong" />
            <p>
              <span className="font-semibold">Chat expires in 24 hours</span>. Swap socials or start a Crew before it disappears.
            </p>
          </div>
        )}

        <div className="px-4 py-3 bg-primary/5 border-b flex items-start gap-2">
          <Sparkles className="h-4 w-4 text-primary mt-0.5 shrink-0" />
          <p className="text-sm text-foreground">
            <span className="font-semibold">Icebreaker:</span> {icebreaker}
          </p>
        </div>

        {isExpired ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-2">
            <Clock className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-semibold">This chat has ended</p>
            <p className="text-xs text-muted-foreground max-w-xs">
              Tagged connections moved to your Crews. Find them on your profile to keep the conversation going.
            </p>
          </div>
        ) : (
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
            {event.hostMessage && (
              // The organiser's message, sent automatically to everyone who registers. It is read
              // from the event each time, so an edit by the host shows straight away.
              <div className="flex gap-2">
                <Avatar className="h-7 w-7 shrink-0">
                  <AvatarImage src={event.organizer?.avatar || undefined} alt={hostName} className="object-cover" />
                  <AvatarFallback className="text-[10px] font-semibold bg-primary/10 text-primary">{initials(hostName)}</AvatarFallback>
                </Avatar>
                <div className="max-w-[75%] flex flex-col items-start">
                  <span className="text-xs text-muted-foreground mb-0.5">{hostName} · Host</span>
                  <div className="px-3 py-2 rounded-2xl text-sm bg-secondary text-secondary-foreground whitespace-pre-line">
                    {event.hostMessage}
                  </div>
                </div>
              </div>
            )}
            {status === 'loading' && messages.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">Loading the chat...</p>
            )}
            {status === 'error' && messages.length === 0 && (
              <div className="py-6 text-center text-sm text-muted-foreground">
                <p>The chat didn't load.</p>
                <Button type="button" variant="link" onClick={() => void loadEventChat(event.id)}>Try again</Button>
              </div>
            )}
            {status === 'ready' && shared && messages.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No messages yet. Everyone registered on SYNC can read what you write here.
              </p>
            )}
            {messages.map(m => {
              const isMe = m.authorId === currentUser.id;
              const isBot = m.authorId === 'sync-bot';
              if (isBot) {
                return (
                  <div key={m.id} className="text-center">
                    <span className="text-xs text-muted-foreground bg-secondary px-3 py-1 rounded-full">
                      {m.content}
                    </span>
                  </div>
                );
              }
              const openProfile = () => {
                const p = event.participants?.find(x => x.id === m.authorId) ?? findPerson(m.authorId);
                if (p) setProfileParticipant(p);
              };
              return (
                <div key={m.id} className={`flex gap-2 ${isMe ? 'flex-row-reverse' : ''}`}>
                  {!isMe && (
                    <button type="button" onClick={openProfile} className="shrink-0 rounded-full focus:outline-none focus:ring-2 focus:ring-primary">
                      <Avatar className="h-7 w-7">
                        <AvatarImage src={m.authorAvatar || undefined} alt={m.authorName} className="object-cover" />
                        <AvatarFallback className="text-[10px] font-semibold bg-secondary text-secondary-foreground">{initials(m.authorName)}</AvatarFallback>
                      </Avatar>
                    </button>
                  )}
                  <div className={`max-w-[75%] ${isMe ? 'items-end' : 'items-start'} flex flex-col`}>
                    {!isMe && (
                      <button
                        type="button"
                        onClick={openProfile}
                        className="text-xs text-muted-foreground mb-0.5 hover:text-primary hover:underline"
                      >
                        {m.authorName}
                      </button>
                    )}
                    {m.type === 'meme' ? (
                      <img src={m.content} alt="meme" className="rounded-xl max-w-full" />
                    ) : (
                      <div className={`px-3 py-2 rounded-2xl text-sm ${isMe ? 'bg-primary text-primary-foreground' : 'bg-secondary text-secondary-foreground'}`}>
                        {m.content}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <form onSubmit={handleSend} className="p-3 border-t flex gap-2">
          <Button type="button" variant="outline" size="icon" onClick={sendMeme} title="Send a meme" disabled={isExpired || sending || status !== 'ready'}>
            <ImageIcon className="h-4 w-4" />
          </Button>
          <Input
            value={draft}
            onChange={e => setDraft(e.target.value)}
            placeholder={isExpired ? 'Chat has ended' : 'Respond to the icebreaker...'}
            className="flex-1"
            maxLength={2000}
            disabled={isExpired || status !== 'ready'}
          />
          <Button type="submit" size="icon" aria-label="Send" disabled={!draft.trim() || isExpired || sending || status !== 'ready'}>
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </DialogContent>
      <ParticipantProfileDialog
        participant={profileParticipant}
        open={!!profileParticipant}
        onOpenChange={(o) => { if (!o) setProfileParticipant(null); }}
      />
    </Dialog>
  );
};

export default EventGroupChatDialog;
