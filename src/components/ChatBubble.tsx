import { useEffect, useState } from 'react';
import { CornerUpLeft, SmilePlus } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { mediaLink } from '@/lib/chatMedia';
import { REACTIONS, groupReactions, messageTime, quoteText } from '@/lib/chatMessages';
import { cn } from '@/lib/utils';
import type { ChatMessage } from '@/types/event';

type Media = NonNullable<ChatMessage['media']>;

/** A photo or video at its own shape, so the chat doesn't jump when it loads. */
const ChatMedia = ({ media, from }: { media: Media; from: string }) => {
  const [url, setUrl] = useState(media.url ?? null);
  const [failed, setFailed] = useState(!media.url && !media.path);
  const [retried, setRetried] = useState(false);
  const [large, setLarge] = useState(false);

  useEffect(() => {
    if (media.url || !media.path) return;
    let current = true;
    void mediaLink(media.path).then(link => {
      if (!current) return;
      if (link) setUrl(link);
      else setFailed(true);
    });
    return () => { current = false; };
  }, [media.path, media.url]);

  // The link may have expired while the chat was open: get a new one, once.
  const onError = () => {
    if (!media.path || retried) return setFailed(true);
    setRetried(true);
    void mediaLink(media.path, true).then(link => (link ? setUrl(link) : setFailed(true)));
  };

  const name = media.type === 'video' ? 'video' : 'photo';
  if (failed) {
    return <p className="rounded-2xl bg-secondary px-3 py-2 text-sm text-muted-foreground">This {name} can't be shown here.</p>;
  }
  const { width, height } = media;
  // At most 240px wide and 300px tall, whatever the shape.
  const frame = width && height
    ? { width: Math.min(240, (300 * width) / height), aspectRatio: `${width} / ${height}` }
    : { width: 240, minHeight: 120 };
  if (!url) return <div className="max-w-full rounded-2xl bg-secondary" style={frame} aria-label={`Loading ${name}`} />;
  if (media.type === 'video') {
    return (
      <video
        src={url} controls playsInline preload="metadata" onError={onError} style={frame}
        className="max-w-full rounded-2xl bg-black object-contain" aria-label={`Video from ${from}`}
      />
    );
  }
  return (
    <>
      <button
        type="button" onClick={() => setLarge(true)} aria-label={`Open photo from ${from}`}
        className="block max-w-full overflow-hidden rounded-2xl bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        style={frame}
      >
        <img src={url} alt={`Photo from ${from}`} onError={onError} className="h-full w-full object-cover" />
      </button>
      <Dialog open={large} onOpenChange={setLarge}>
        <DialogContent className="flex w-[calc(100vw-1.5rem)] max-w-3xl items-center justify-center overflow-hidden rounded-2xl p-3 pt-12">
          <DialogTitle className="sr-only">Photo from {from}</DialogTitle>
          <DialogDescription className="sr-only">The photo at full size</DialogDescription>
          <img src={url} alt={`Photo from ${from}`} className="max-h-[75dvh] max-w-full rounded-xl object-contain" />
        </DialogContent>
      </Dialog>
    </>
  );
};

interface Props {
  message: ChatMessage;
  isMe: boolean;
  myId: string;
  /** First name of the other person. */
  otherName: string;
  /** The message this one answers, when there is one. */
  repliedTo?: ChatMessage;
  onReply: () => void;
  onReact: (emoji: string | null) => void;
  onShowOriginal: (id: string) => void;
}

/** One message: what it answers, the text or file, reactions, then when it was sent, react and reply. */
const ChatBubble = ({ message: m, isMe, myId, otherName, repliedTo, onReply, onReact, onShowOriginal }: Props) => {
  const [picking, setPicking] = useState(false);
  const at = new Date(m.timestamp);
  const mine = m.reactions?.find(r => r.userId === myId)?.emoji;
  const toggle = (emoji: string) => onReact(mine === emoji ? null : emoji);
  const action =
    'flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <div id={`message-${m.id}`} className={cn('flex scroll-mt-4 flex-col gap-1 rounded-2xl transition-colors duration-500', isMe ? 'items-end' : 'items-start')}>
      {repliedTo && (
        <button
          type="button"
          onClick={() => onShowOriginal(repliedTo.id)}
          className="max-w-[75%] border-l-2 border-primary/40 py-0.5 pl-2 text-left text-xs text-muted-foreground hover:text-foreground"
        >
          <span className="block font-medium">{repliedTo.authorId === myId ? 'You' : otherName}</span>
          <span className="line-clamp-2 break-words">{quoteText(repliedTo)}</span>
        </button>
      )}
      {m.media && <ChatMedia media={m.media} from={isMe ? 'you' : otherName} />}
      {m.content && (
        <div className={cn('max-w-[75%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm', isMe ? 'bg-primary text-primary-foreground' : 'bg-secondary text-secondary-foreground')}>
          {m.content}
        </div>
      )}
      <div className={cn('flex items-center', isMe && 'flex-row-reverse')}>
        <time dateTime={at.toISOString()} className="px-1 text-[11px] text-muted-foreground">{messageTime(at)}</time>
        <Popover open={picking} onOpenChange={setPicking}>
          <PopoverTrigger className={action} aria-label="React to this message">
            <SmilePlus className="h-4 w-4" />
          </PopoverTrigger>
          <PopoverContent side="top" collisionPadding={8} align={isMe ? 'end' : 'start'} className="flex w-auto rounded-full p-1">
            {REACTIONS.map(emoji => (
              <button
                key={emoji}
                type="button"
                aria-label={`React with ${emoji}`}
                aria-pressed={mine === emoji}
                onClick={() => { toggle(emoji); setPicking(false); }}
                className={cn('flex h-11 w-11 items-center justify-center rounded-full text-xl hover:bg-secondary', mine === emoji && 'bg-secondary')}
              >
                {emoji}
              </button>
            ))}
          </PopoverContent>
        </Popover>
        <button type="button" onClick={onReply} className={action} aria-label="Reply to this message">
          <CornerUpLeft className="h-4 w-4" />
        </button>
        {groupReactions(m, myId).map(r => (
          <button
            key={r.emoji}
            type="button"
            onClick={() => toggle(r.emoji)}
            aria-label={r.mine ? `Take back your ${r.emoji}` : `React with ${r.emoji} too`}
            className="flex h-9 min-w-9 items-center justify-center gap-1 rounded-full px-1.5 text-base hover:bg-secondary/60"
          >
            {r.emoji}{r.count > 1 && <span className="text-[11px] text-muted-foreground">{r.count}</span>}
          </button>
        ))}
      </div>
    </div>
  );
};

export default ChatBubble;
