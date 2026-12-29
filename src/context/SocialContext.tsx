import { createContext, useContext, useEffect, useState, ReactNode, useCallback, useMemo } from 'react';
import { getConnectionsDb, isDbId, reactToMessageDb, sendMessageDb, useConnectionsDb } from '@/lib/connectionsDb';
import { sendEventMessage, useEventChatsDb } from '@/lib/eventChatsDb';
import { withReaction } from '@/lib/chatMessages';
import { readSampleChats, sampleMediaUrl, saveSampleChats } from '@/lib/sampleChats';
import type { PreparedMedia } from '@/lib/chatMedia';
import { toast } from '@/hooks/use-toast';
import { ChatMessage, Participant, Organizer, Group } from '@/types/event';
import { currentUser } from '@/data/mockData';

interface DMThread {
  withId: string;
  messages: ChatMessage[];
}

export interface OrganizerDMThread {
  organizer: Organizer;
  eventTitle: string;
  messages: ChatMessage[];
}

interface GroupChat {
  eventId: string;
  messages: ChatMessage[];
}

export interface CrewChat {
  crew: Group;
  messages: ChatMessage[];
}

interface SocialContextValue {
  currentUser: Participant;
  following: Set<string>;
  followers: Set<string>;
  toggleFollow: (id: string) => void;
  isMutual: (id: string) => boolean;
  dms: Record<string, DMThread>;
  /** Sends a message, optionally answering another and with a photo or video. False when it didn't send. */
  sendDM: (toId: string, content: string, extra?: { replyToId?: string; media?: PreparedMedia }) => Promise<boolean>;
  /** Sets, replaces or (with null) takes back your reaction to a message. */
  reactToDM: (withId: string, messageId: string, emoji: string | null) => void;
  organizerDms: Record<string, OrganizerDMThread>;
  sendOrganizerMessage: (organizer: Organizer, eventTitle: string, content: string) => void;
  groupChats: Record<string, GroupChat>;
  /** Sends to an event's group chat. False when it didn't send. */
  sendGroupMessage: (eventId: string, content: string, type?: 'text' | 'meme') => Promise<boolean>;
  ensureGroupChat: (eventId: string, seedMessages: ChatMessage[]) => void;
  crewChats: Record<string, CrewChat>;
  ensureCrewChat: (crew: Group) => void;
  sendCrewMessage: (crewId: string, content: string) => void;
}


const SocialContext = createContext<SocialContextValue | null>(null);

export const useSocial = () => {
  const ctx = useContext(SocialContext);
  if (!ctx) throw new Error('useSocial must be used within SocialProvider');
  return ctx;
};

export const SocialProvider = ({ children }: { children: ReactNode }) => {
  // A new member follows no one and has no followers yet.
  const [following, setFollowing] = useState<Set<string>>(new Set());
  const [followers] = useState<Set<string>>(new Set());
  const [localDms, setDms] = useState<Record<string, DMThread>>({});
  // Chats with real connections live in the database; sample chats (admin test mode) stay here.
  const db = useConnectionsDb();
  // Sample chats are kept on this device per account, so their history survives a reload too.
  const sampleOwner = db.userId;
  useEffect(() => setDms(readSampleChats(sampleOwner)), [sampleOwner]);
  const updateSampleChats = useCallback((change: (prev: Record<string, DMThread>) => Record<string, DMThread>) => {
    setDms(prev => {
      const next = change(prev);
      saveSampleChats(getConnectionsDb().userId, next);
      return next;
    });
  }, []);
  const dms = useMemo<Record<string, DMThread>>(() => {
    const out = { ...localDms };
    Object.entries(db.messages).forEach(([withId, messages]) => { out[withId] = { withId, messages }; });
    return out;
  }, [localDms, db.messages]);
  const [organizerDms, setOrganizerDms] = useState<Record<string, OrganizerDMThread>>({});
  // Live events' group chats are shared through the database; sample events' chats stay here.
  const [localGroupChats, setGroupChats] = useState<Record<string, GroupChat>>({});
  const eventChats = useEventChatsDb();
  const groupChats = useMemo<Record<string, GroupChat>>(() => {
    const out = { ...localGroupChats };
    eventChats.chats.forEach((_, eventId) => { out[eventId] = { eventId, messages: eventChats.messages[eventId] ?? [] }; });
    return out;
  }, [localGroupChats, eventChats.chats, eventChats.messages]);
  const [crewChats, setCrewChats] = useState<Record<string, CrewChat>>({});


  const toggleFollow = useCallback((id: string) => {
    setFollowing(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const isMutual = useCallback((id: string) => following.has(id) && followers.has(id), [following, followers]);

  const sendDM = useCallback<SocialContextValue['sendDM']>(async (toId, content, extra = {}) => {
    if (getConnectionsDb().connections.has(toId)) {
      const error = await sendMessageDb(toId, content, extra);
      if (error) toast({ title: "Your message didn't send", description: 'Please try again in a moment.', variant: 'destructive' });
      return !error;
    }
    const { media } = extra;
    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      authorId: currentUser.id,
      authorName: currentUser.name,
      authorAvatar: currentUser.avatar,
      content,
      type: 'text',
      timestamp: new Date(),
      replyToId: extra.replyToId,
      media: media && { type: media.type, url: await sampleMediaUrl(media), width: media.width, height: media.height },
    };
    updateSampleChats(prev => ({
      ...prev,
      [toId]: {
        withId: toId,
        messages: [...(prev[toId]?.messages || []), msg],
      },
    }));
    return true;
  }, [updateSampleChats]);

  const reactToDM = useCallback((withId: string, messageId: string, emoji: string | null) => {
    if (getConnectionsDb().connections.has(withId)) {
      void reactToMessageDb(withId, messageId, emoji).then(error => {
        if (error) toast({ title: "Your reaction didn't save", description: 'Please try again in a moment.', variant: 'destructive' });
      });
      return;
    }
    updateSampleChats(prev => prev[withId]
      ? { ...prev, [withId]: { withId, messages: prev[withId].messages.map(m => (m.id === messageId ? withReaction(m, currentUser.id, emoji) : m)) } }
      : prev);
  }, [updateSampleChats]);

  const ensureGroupChat = useCallback((eventId: string, seedMessages: ChatMessage[]) => {
    // Never sample messages in a real chat: they would show under real members' names.
    if (isDbId(eventId)) return;
    setGroupChats(prev => {
      if (prev[eventId]) return prev;
      return { ...prev, [eventId]: { eventId, messages: seedMessages } };
    });
  }, []);

  const sendGroupMessage = useCallback(async (eventId: string, content: string, type: 'text' | 'meme' = 'text') => {
    if (isDbId(eventId)) {
      const sent = await sendEventMessage(eventId, content, type);
      if (!sent) toast({ title: "Your message didn't send", description: 'Please try again in a moment.', variant: 'destructive' });
      return sent;
    }
    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      authorId: currentUser.id,
      authorName: currentUser.name,
      authorAvatar: currentUser.avatar,
      content,
      type,
      timestamp: new Date(),
    };
    setGroupChats(prev => ({
      ...prev,
      [eventId]: {
        eventId,
        messages: [...(prev[eventId]?.messages || []), msg],
      },
    }));
    return true;
  }, []);

  const sendOrganizerMessage = useCallback((organizer: Organizer, eventTitle: string, content: string) => {
    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      authorId: currentUser.id,
      authorName: currentUser.name,
      authorAvatar: currentUser.avatar,
      content,
      type: 'text',
      timestamp: new Date(),
    };
    setOrganizerDms(prev => ({
      ...prev,
      [organizer.id]: {
        organizer,
        eventTitle: prev[organizer.id]?.eventTitle ?? eventTitle,
        messages: [...(prev[organizer.id]?.messages || []), msg],
      },
    }));
  }, []);

  const ensureCrewChat = useCallback((crew: Group) => {
    setCrewChats(prev => {
      if (prev[crew.id]) return prev;
      const seed: ChatMessage = {
        id: `crew-seed-${crew.id}`,
        authorId: 'sync-bot',
        authorName: 'Sync',
        authorAvatar: '',
        content: `Welcome to ${crew.name}. ${crew.reason}.`,
        type: 'text',
        timestamp: new Date(),
      };
      return { ...prev, [crew.id]: { crew, messages: [seed] } };
    });
  }, []);

  const sendCrewMessage = useCallback((crewId: string, content: string) => {
    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      authorId: currentUser.id,
      authorName: currentUser.name,
      authorAvatar: currentUser.avatar,
      content,
      type: 'text',
      timestamp: new Date(),
    };
    setCrewChats(prev => {
      const existing = prev[crewId];
      if (!existing) return prev;
      return { ...prev, [crewId]: { ...existing, messages: [...existing.messages, msg] } };
    });
  }, []);

  return (
    <SocialContext.Provider
      value={{
        currentUser,
        following,
        followers,
        toggleFollow,
        isMutual,
        dms,
        sendDM,
        reactToDM,
        organizerDms,
        sendOrganizerMessage,
        groupChats,
        sendGroupMessage,
        ensureGroupChat,
        crewChats,
        ensureCrewChat,
        sendCrewMessage,
      }}
    >

      {children}
    </SocialContext.Provider>
  );
};
