import type { ChatMessage } from '@/types/event';
import type { PreparedMedia } from '@/lib/chatMedia';

/**
 * Chats with sample people (admin test mode). They never reach the database, so they are kept on
 * this device, per account, to behave like real ones after a reload.
 */
type Threads = Record<string, { withId: string; messages: ChatMessage[] }>;

const key = (userId: string) => `sync.sampleChats.v1.${userId}`;

export const readSampleChats = (userId: string | null): Threads => {
  if (!userId) return {};
  try {
    const threads = JSON.parse(window.localStorage.getItem(key(userId)) ?? '{}') as Threads;
    Object.values(threads).forEach(t => t.messages.forEach(m => { m.timestamp = new Date(m.timestamp); }));
    return threads;
  } catch {
    return {};
  }
};

export const saveSampleChats = (userId: string | null, threads: Threads) => {
  if (!userId) return;
  try {
    window.localStorage.setItem(
      key(userId),
      // blob: links die with the page, so a sample video keeps its place but not its file.
      JSON.stringify(threads, (k, v) => (k === 'url' && typeof v === 'string' && v.startsWith('blob:') ? undefined : v)),
    );
  } catch {
    // Storage full or blocked: the chat still works until the page closes.
  }
};

/** Photos are small enough to keep with the chat; videos only last until the page closes. */
export const sampleMediaUrl = (media: PreparedMedia): Promise<string> =>
  media.type === 'video'
    ? Promise.resolve(media.previewUrl)
    : new Promise(resolve => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => resolve(media.previewUrl);
        reader.readAsDataURL(media.blob);
      });
