import { createContext, useContext, useState, ReactNode, useCallback, useMemo } from 'react';
import { getConnectionsDb, sendMessageDb, useConnectionsDb } from '@/lib/connectionsDb';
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
  sendDM: (toId: string, content: string) => void;
  organizerDms: Record<string, OrganizerDMThread>;
  sendOrganizerMessage: (organizer: Organizer, eventTitle: string, content: string) => void;
  groupChats: Record<string, GroupChat>;
  sendGroupMessage: (eventId: string, content: string, type?: 'text' | 'meme') => void;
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
  const dms = useMemo<Record<string, DMThread>>(() => {
    const out = { ...localDms };
    Object.entries(db.messages).forEach(([withId, messages]) => { out[withId] = { withId, messages }; });
    return out;
  }, [localDms, db.messages]);
  const [organizerDms, setOrganizerDms] = useState<Record<string, OrganizerDMThread>>({});
  const [groupChats, setGroupChats] = useState<Record<string, GroupChat>>({});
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

  const sendDM = useCallback((toId: string, content: string) => {
    if (getConnectionsDb().connections.has(toId)) {
      void sendMessageDb(toId, content).then(error => {
        if (error) toast({ title: "Your message didn't send", description: 'Please try again in a moment.', variant: 'destructive' });
      });
      return;
    }
    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      authorId: currentUser.id,
      authorName: currentUser.name,
      authorAvatar: currentUser.avatar,
      content,
      type: 'text',
      timestamp: new Date(),
    };
    setDms(prev => ({
      ...prev,
      [toId]: {
        withId: toId,
        messages: [...(prev[toId]?.messages || []), msg],
      },
    }));
  }, []);

  const ensureGroupChat = useCallback((eventId: string, seedMessages: ChatMessage[]) => {
    setGroupChats(prev => {
      if (prev[eventId]) return prev;
      return { ...prev, [eventId]: { eventId, messages: seedMessages } };
    });
  }, []);

  const sendGroupMessage = useCallback((eventId: string, content: string, type: 'text' | 'meme' = 'text') => {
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
