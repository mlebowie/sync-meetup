import { format, isSameYear } from 'date-fns';
import type { ChatMessage } from '@/types/event';

/** One tap away on every message. One reaction per person; picking another replaces it. */
export const REACTIONS = ['❤️', '😂', '👍', '🎉', '😮', '😢'];

/** "28 Dec, 22:16", with the year once it's not this year. */
export const messageTime = (at: Date, now = new Date()): string =>
  format(at, isSameYear(at, now) ? 'd MMM, HH:mm' : 'd MMM yyyy, HH:mm');

/** The same emoji from both people shows once, with a 2. */
export const groupReactions = (m: Pick<ChatMessage, 'reactions'>, myId: string) => {
  const out: { emoji: string; count: number; mine: boolean }[] = [];
  (m.reactions ?? []).forEach(r => {
    const known = out.find(x => x.emoji === r.emoji);
    if (known) {
      known.count += 1;
      known.mine ||= r.userId === myId;
    } else out.push({ emoji: r.emoji, count: 1, mine: r.userId === myId });
  });
  return out;
};

/** The message with one person's reaction set, replaced or (with null) taken back. */
export const withReaction = (m: ChatMessage, userId: string, emoji: string | null): ChatMessage => ({
  ...m,
  reactions: [...(m.reactions ?? []).filter(r => r.userId !== userId), ...(emoji ? [{ userId, emoji }] : [])],
});

/** What a quote of this message says. */
export const quoteText = (m: Pick<ChatMessage, 'content' | 'media'>): string =>
  m.content || (m.media?.type === 'video' ? 'Video' : 'Photo');

/**
 * The full history from the database, plus anything that arrived or was sent while it was loading,
 * oldest first. Nothing already on screen is ever dropped.
 */
export const mergeHistory = (loaded: ChatMessage[], onScreen: ChatMessage[]): ChatMessage[] => {
  const ids = new Set(loaded.map(m => m.id));
  const late = onScreen.filter(m => !ids.has(m.id));
  return late.length ? [...loaded, ...late].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime()) : loaded;
};
