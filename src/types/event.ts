/** The social energy of an event: chill → social → lively. */
export type Vibe = 'chill' | 'social' | 'lively';
export type GroupSize = 'small' | 'medium' | 'large';
export type Recurrence = 'weekly' | 'biweekly' | 'monthly' | 'one-off';

export interface PastAttendance {
  eventId: string;
  seriesId?: string;
  title: string;
  date: Date;
  category: string;
  coAttendeeIds: string[];
  /** Human-readable location of the event */
  location?: string;
  /** Total people who showed up to this occurrence */
  attendeeCount?: number;
  /** Approximate coordinates for map pins */
  lat?: number;
  lng?: number;
}

export interface Participant {
  id: string;
  name: string;
  avatar: string;
  bio?: string;
  neighborhood?: string;
  preferredActivities?: string[];
  /** Interest ids (sample people only; a real connection's are loaded when their card opens). */
  interests?: string[];
  pastEvents?: string[];
  /** Past event titles / series this user reliably shows up to */
  recurringSeries?: string[];
  /** Total events attended (used to show momentum / consistency) */
  totalAttended?: number;
  /** Past events you and this member were both registered for (from the database). */
  sharedEvents?: number;
  /** Detailed recent attendance history (drives last-attended card, map, feed) */
  recentHistory?: PastAttendance[];
  /** Social media handles, shown as icons on their profile to their connections only */
  social?: {
    instagram?: string;
    linkedin?: string;
    whatsapp?: string;
  };
}

export interface Organizer {
  id: string;
  name: string;
  type: 'person' | 'company';
  avatar?: string;
  rating: number; // 0-5
  reviewCount: number;
  location: string;
  eventsHosted: number;
  bio?: string;
  photos?: string[];
  eventTypes?: string[];
  social?: {
    website?: string;
    /** The handle, without @. */
    instagram?: string;
    linkedin?: string;
    email?: string;
  };
  testimonials?: {
    author: string;
    rating: number;
    text: string;
    date: Date;
  }[];
  recentReview?: {
    author: string;
    rating: number;
    text: string;
    date: Date;
  };
}

export interface Event {
  organizer?: Organizer;
  id: string;
  title: string;
  description: string;
  date: Date;
  /** Last day of an event that runs over several days (a market from 5 to 8 Dec). */
  endDate?: Date;
  /** When it ends, if the event's page says so (any length, unlike endDate). */
  endsAt?: Date;
  /** Taken out of the feed while curating. Only an admin's account can load these. */
  hidden?: boolean;
  time: string;
  location: string;
  venueName?: string;
  /** Part of the city the venue is in, such as Foz; shown after the venue on the card. */
  neighbourhood?: string;
  imageUrl: string;
  source: 'meetup' | 'eventbrite' | 'luma' | 'agenda-porto' | 'porto-coffee-week' | 'expat-girls-porto' | 'partner' | 'fisga' | 'ma-to' | 'look-sharp';
  vibe: Vibe;
  groupSize: GroupSize;
  maxParticipants: number;
  currentParticipants: number;
  participants: Participant[];
  category: string;
  tags: string[];
  /** Homefeed sections chosen in /curate (from `section:<id>` tags). */
  sections?: string[];
  isAttending?: boolean;
  icebreaker?: string;
  /** Recurring series identifier — events in the same series repeat. */
  seriesId?: string;
  /** How often the series repeats. */
  recurrence?: Recurrence;
  womenOnly?: boolean;
  /** Marked in Curate as a good first event: low-key and open to everyone. */
  goodFirstEvent?: boolean;
  lgbtqFriendly?: boolean;
  petFriendly?: boolean;
  trending?: boolean;
  /** The curator tagged it sold out. */
  soldOut?: boolean;
  /** Link back to the original listing (Eventbrite / Meetup / Lu.ma). */
  sourceUrl?: string;
  /** A real collected event; its date must never be replaced with a sample date. */
  live?: boolean;
  /** Listed by a SYNC partner organisation. */
  partner?: boolean;
  /** The organiser's message to attendees, shown first in the group chat. */
  hostMessage?: string;
  /** Full, and its own platform (Meetup, Eventbrite, Lu.ma) keeps a waitlist to link to. */
  platformWaitlist?: boolean;
  /** Where to sign up, when it differs from the listing (a partner's own Luma page). */
  registerUrl?: string;
  /** A partner's WhatsApp group, the easiest way to join them. */
  whatsappUrl?: string;
  /** Other pages listing the same event (collected from another platform). */
  alsoOn?: string[];
  /** Pinned to the Featured spotlight at the top of the feed. */
  featured?: boolean;
  /** When the event was published to SYNC's feed (for "Just added"). */
  addedAt?: Date;
  /** Private: kept out of the feed, search and partner sections; opened only from its share link. */
  unlisted?: boolean;
  /** Price as shown on the source page, e.g. "Free" or "€12". */
  priceLabel?: string;
}

export interface Interest {
  id: string;
  label: string;
  icon: string;
  selected?: boolean;
}

export interface FilterState {
  vibe: Vibe[];
  groupSize: GroupSize[];
  interests: string[];
  location: string[];
  /** Only events at least one of your connections is going to. */
  followFriends?: boolean;
  womenOnly?: boolean;
  lgbtqFriendly?: boolean;
  petFriendly?: boolean;
}

export interface ChatMessage {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  content: string;
  type: 'text' | 'meme';
  timestamp: Date;
  /** The message this one answers. */
  replyToId?: string;
  /** One per person; `userId` is 'me' for your own. */
  reactions?: { userId: string; emoji: string }[];
  /** A photo or video: `path` in private storage for real chats, `url` for sample ones. */
  media?: { type: 'image' | 'video'; path?: string; url?: string; width?: number; height?: number };
}

/** A connection a user made by tagging another attendee after an event. */
export interface TaggedConnection {
  participantId: string;
  eventId: string;
  eventTitle: string;
  /** Interest category of that event, for conversation ideas in the first chat. */
  eventCategory?: string;
  note?: string;
  taggedAt: Date;
}

/** An auto-suggested crew built from repeated co-attendance or mutual tags. */
export interface Group {
  id: string;
  name: string;
  reason: string;
  memberIds: string[];
  seriesId?: string;
}
