import { useState, useRef, useEffect, useMemo } from 'react';
import { useEvents } from '@/context/EventsContext';
import { upcomingDatesOf } from '@/lib/series';
import SeriesDatesDialog from './SeriesDatesDialog';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Event, Participant } from '@/types/event';
import { MessageSquare, Heart, UserPlus, Forward, Ticket, Repeat } from 'lucide-react';
import ParticipantAvatars from './ParticipantAvatars';
import OrganizerPopover from './OrganizerPopover';
import EventDetailsModal from './EventDetailsModal';
import EventPhotoCarousel from './EventPhotoCarousel';
import AttendConfirmationDialog from './AttendConfirmationDialog';
import CancelRegistrationDialog, { registrationCancelledToast } from './CancelRegistrationDialog';
import WaitlistDialog from './WaitlistDialog';
import { platformWaitlist } from '@/lib/waitlist';
import InviteFriendsDialog from './InviteFriendsDialog';
import InvitedSummary from './InvitedSummary';
import { useInvites } from '@/context/InvitesContext';
import { useActivityHistory } from '@/context/ActivityHistoryContext';
import { vibeMeta } from '@/lib/vibe';
import { useWishlist } from '@/context/WishlistContext';
import { useAttending } from '@/context/AttendingContext';
import { useSocial } from '@/context/SocialContext';
import { cn } from '@/lib/utils';
import { Calendar06, Clock01, Marker02 } from './icons/StratisIcons';
import { useToast } from '@/hooks/use-toast';
import { getUserProfile } from '@/lib/userProfile';
import { shareEvent } from '@/lib/shareEvent';
import { priceInfo, isPaid } from '@/lib/price';
import { ticketUrl, setTicketPending, useTicketPending } from '@/lib/ticketing';
import TicketSheet from './TicketSheet';
import SignupSheet from './SignupSheet';
import { takePendingIntent, IntentAction } from '@/lib/pendingIntent';
import { recordTicketClickDb, registerAttendanceDb, useConnectionsDb } from '@/lib/connectionsDb';
import { venueLine } from '@/lib/venueLine';
import { startTime24 } from '@/lib/startTime';

/** The pill above the title on recurring events. */
const RECURRENCE_LABELS: Partial<Record<string, string>> = { weekly: 'Weekly', biweekly: 'Every 2 weeks', monthly: 'Monthly' };
import { eventDayLabel } from '@/lib/eventDay';
import { standInPhoto } from '@/lib/liveEvents';

interface EventCardProps {
  event: Event;
  onAttend?: (eventId: string) => void;
  onParticipantClick?: (participant: Participant) => void;
  onOpenGroupChat?: (event: Event) => void;
  guest?: boolean;
  /** Open the details straight away (a shared link to this event). */
  openDetailsOnMount?: boolean;
  /** Called when those details are closed. */
  onDetailsClosed?: () => void;
  /**
   * "feature": no description. The photo fills the width of the card, with the labels,
   * title, date and place on it. Used for the member's first event so it stands out.
   */
  layout?: 'default' | 'feature';
  /**
   * Beside something taller (a host card): the photo grows to fill the row.
   * Otherwise the card fills its row with space above the date.
   */
  fillHeight?: boolean;
}



/** Display names for each listing site. */
export const sourceLabels: Record<string, string> = {
  meetup: 'Meetup',
  eventbrite: 'Eventbrite',
  luma: 'Lu.ma',
  'agenda-porto': 'Agenda Porto',
  fisga: 'Fisga',
  'ma-to': 'ma.to',
  'look-sharp': 'LOOK.Sharp',
  'porto-coffee-week': 'Porto Coffee Week',
  'expat-girls-porto': 'Expat Girls Porto',
  partner: 'Partner',
};


const EventCard = ({ event, onAttend, onParticipantClick, onOpenGroupChat, guest = false, openDetailsOnMount = false, onDetailsClosed, layout = 'default', fillHeight = false }: EventCardProps) => {
  const navigate = useNavigate();
  const { isAttending: isAttendingFn, toggle: toggleAttending } = useAttending();
  const { ensureGroupChat } = useSocial();
  // Single source of truth: the attending store (persisted). The per-event flag
  // is only an initial hint, so it must not keep the card "Attending" after a cancel.
  const isAttending = isAttendingFn(event.id);
  const [, setIsHovered] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(openDetailsOnMount);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [waitlistOpen, setWaitlistOpen] = useState(false);
  const [cancelArmed, setCancelArmed] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [signupAction, setSignupAction] = useState<IntentAction | null>(null);
  // Shared across every card for this event, and re-read when the person comes back to SYNC.
  const ticketPending = useTicketPending(event.id);
  const price = priceInfo(event.priceLabel);
  // Paid events with a ticket link go through "Get tickets" instead of registering in one tap.
  const paid = isPaid(price) && !!ticketUrl(event);
  const markTicketPending = (pending: boolean) => setTicketPending(event.id, pending);
  const { getInvited } = useInvites();
  const armTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chatTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { crossedPathsWith } = useActivityHistory();
  const { toast } = useToast();
  const cardRef = useRef<HTMLDivElement>(null);
  const { isWishlisted, toggle: toggleWishlist } = useWishlist();
  const wishlisted = isWishlisted(event.id);
  const isFull = event.maxParticipants > 0 && event.currentParticipants >= event.maxParticipants;
  const primaryLabel = isAttending
    ? (cancelArmed ? 'Cancel registration?' : 'Attending')
    : isFull ? 'Event Full' : paid ? 'Get tickets' : 'Register';
  // SYNC sells no tickets yet: a full event links to its platform's waitlist, if it has one.
  const waitlist = isFull && !isAttending ? platformWaitlist(event) : null;

  const disarmCancel = () => {
    if (armTimer.current) clearTimeout(armTimer.current);
    armTimer.current = null;
    setCancelArmed(false);
  };

  const cancelAutoChat = () => {
    if (chatTimer.current) clearTimeout(chatTimer.current);
    chatTimer.current = null;
  };

  useEffect(() => () => {
    if (armTimer.current) clearTimeout(armTimer.current);
    if (chatTimer.current) clearTimeout(chatTimer.current);
  }, []);

  // Just signed up from this event? Finish what they started: register,
  // open the ticket sheet or join the waitlist.
  // Wait until the new account's registrations have loaded from the database: that load replaces this
  // device's list, so a registration made before it would show "You're registered" and then vanish.
  const db = useConnectionsDb();
  // Familiar faces: people you've been to past events with (from the database), never yourself.
  const familiarCount = guest ? 0 : event.participants.filter(p => p.id !== db.userId && (p.sharedEvents ?? crossedPathsWith(p.id)) > 0).length;
  const accountLoaded = !!db.userId && db.ready;
  useEffect(() => {
    if (guest || !accountLoaded) return;
    const intent = takePendingIntent(event.id);
    if (!intent) return;
    const name = getUserProfile()?.firstName;
    const t = setTimeout(() => {
      cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (intent.action === 'tickets' && paid) {
        toast({ title: name ? `Welcome to SYNC, ${name}` : 'Welcome to SYNC', description: 'Next, get your tickets.' });
        setTicketOpen(true);
      } else if (intent.action === 'waitlist' || (isFull && !isAttending)) {
        toast({ title: name ? `Welcome to SYNC, ${name}` : 'Welcome to SYNC' });
      } else if (!isAttending) {
        toast({ title: name ? `Welcome to SYNC, ${name}` : 'Welcome to SYNC', description: `You're registered for ${event.title}.` });
        registerAttendance();
        // Saved straight away too, rather than only when the device list syncs.
        void registerAttendanceDb(event.id);
      }
    }, 400);
    return () => clearTimeout(t);
    // Runs once when this card first renders for a signed-in member.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guest, event.id, accountLoaded]);

  // Reset the armed state if the user leaves the event (or re-joins elsewhere)
  useEffect(() => { if (!isAttending) disarmCancel(); }, [isAttending]);

  const handleAttend = () => {
    // Full: nothing to register for here; the waitlist link (if any) is beside the button.
    if (isFull && !isAttending) return;
    if (guest) {
      // Ask for an account first, right here on the event (Figma G1/G2).
      setSignupAction(isFull ? 'waitlist' : paid ? 'tickets' : 'register');
      return;
    }
    if (isAttending) {
      if (cancelArmed) {
        disarmCancel();
        setCancelOpen(true);
      } else {
        setCancelArmed(true);
        if (armTimer.current) clearTimeout(armTimer.current);
        armTimer.current = setTimeout(() => setCancelArmed(false), 4000);
      }
      return;
    }
    if (paid) {
      setTicketOpen(true);
      return;
    }
    registerAttendance();
  };

  /** Marks the person as going and opens the confirmation (and, after 10s, the group chat). */
  const registerAttendance = () => {
    toggleAttending(event.id);
    onAttend?.(event.id);
    ensureGroupChat(event.id, []);
    setConfirmOpen(true);
    // Drop the user into the event group chat 10s after registering
    if (onOpenGroupChat) {
      cancelAutoChat();
      chatTimer.current = setTimeout(() => {
        chatTimer.current = null;
        setConfirmOpen(false);
        setDetailsOpen(false);
        onOpenGroupChat(event);
      }, 10_000);
    }
  };

  const handleShare = (e: React.MouseEvent) => {
    e.stopPropagation();
    void shareEvent(event, toast);
  };

  const confirmCancel = () => {
    disarmCancel();
    cancelAutoChat();
    setCancelOpen(false);
    toggleAttending(event.id);
    onAttend?.(event.id);
    toast(registrationCancelledToast(event));
  };

  // Repeating events: every upcoming date, for the pop-up behind the frequency pill.
  const { events: allEvents } = useEvents();
  const seriesDates = useMemo(() => upcomingDatesOf(event, allEvents), [event, allEvents]);
  const recurrenceLabel = (event.recurrence && RECURRENCE_LABELS[event.recurrence]) || null;
  const [datesOpen, setDatesOpen] = useState(false);

  // Pieces shared by both layouts. The feature layout keeps only the essentials:
  // no wishlist, share or group chat buttons, and one "Invite a friend" button.
  const feature = layout === 'feature';
  // The feature card is dark sage with cream text, so it stands out from the grey-pink cards.
  const secondaryTone = feature
    ? 'bg-transparent border-event-card/70 text-event-card hover:bg-event-card/10 hover:text-event-card'
    : 'bg-blush border-primary-text text-primary-text hover:bg-blush hover:brightness-95 hover:text-primary-text';

  // The pills on the photo: vibe, who it's for, and the price.
  const vibePill = (
    <span
      data-tour="vibe"
      title={vibeMeta(event.vibe).description}
      className="flex items-center gap-1.5 h-7 px-3 rounded-full text-xs font-semibold bg-sage-deep text-event-card"
    >
      <span aria-hidden>{vibeMeta(event.vibe).emoji}</span>
      {vibeMeta(event.vibe).label}
    </span>
  );
  const inclusivityPills = (
    <>
      {event.womenOnly && (
        <span className="flex items-center h-7 px-3 rounded-full text-xs font-semibold bg-pink-700 text-pink-50">Women only</span>
      )}
      {event.lgbtqFriendly && (
        <span className="flex items-center h-7 px-3 rounded-full text-xs font-semibold bg-purple-700 text-purple-50">LGBTQ+ friendly</span>
      )}
      {event.petFriendly && (
        <span className="flex items-center h-7 px-3 rounded-full text-xs font-semibold bg-emerald-800 text-emerald-50">Pet friendly</span>
      )}
    </>
  );
  // Price (Figma option B): grey-pink tag
  const pricePill = price && (
    <span className="flex items-center gap-1.5 h-7 px-3 rounded-full text-xs font-bold bg-event-card text-primary-text">
      <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
      {price.label}
    </span>
  );

  const inclusivityCount = [event.womenOnly, event.lgbtqFriendly, event.petFriendly].filter(Boolean).length;
  const imagePills = (
    // Vibe on the first line, who it's for on the line under it, and the price at the right of the last line.
    // With two or more in that line the pills are slimmer, and smaller on narrow cards (index.css), so they fit.
    <div className="absolute bottom-3 left-3 right-3 [container-type:inline-size]">
      <div className={cn('flex items-end justify-between gap-1.5 [&_span]:whitespace-nowrap', inclusivityCount > 1 && 'photo-pills-slim')}>
        <div className="flex min-w-0 flex-col items-start gap-2">
          {vibePill}
          {inclusivityCount > 0 && (
            <div data-pills className="flex flex-wrap gap-1.5 [&>span]:shrink-0">{inclusivityPills}</div>
          )}
        </div>
        {price && <div data-price className="shrink-0">{pricePill}</div>}
      </div>
    </div>
  );

  // Repeating events: how often. Tap it for every upcoming date.
  const hasRepeatPill = !!recurrenceLabel || seriesDates.length > 1;
  const hasPeopleRow = event.participants.length > 0 || familiarCount > 0 || isFull;
  const repeatPill = (className: string) =>
    hasRepeatPill && (
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setDatesOpen(true); }}
        aria-haspopup="dialog"
        aria-label={`${recurrenceLabel ?? 'More dates'}: see all upcoming dates`}
        className={cn('inline-flex items-center gap-1 rounded-full text-xs font-semibold transition-colors', className)}
      >
        <Repeat className="h-3 w-3" aria-hidden="true" />
        {recurrenceLabel ?? 'More dates'}
      </button>
    );

  const titleHeading = (className: string) => (
    <h3
      role="button"
      tabIndex={0}
      aria-label={`View details for ${event.title}`}
      onClick={(e) => { e.stopPropagation(); setDetailsOpen(true); }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          setDetailsOpen(true);
        }
      }}
      className={cn('leading-snug line-clamp-2 [text-wrap:pretty] cursor-pointer hover:underline', className)}
    >
      {event.title}
    </h3>
  );

  // Title row + organiser
  const titleBlock = (
    <div>
      {repeatPill('mb-2 h-6 px-2.5 bg-primary/10 text-primary-text hover:bg-primary/20')}
      <div className="flex items-start justify-between gap-3">
        {/* One or two lines, with the organiser straight under it on one line. */}
        <div className="min-w-0 flex-1">
          {titleHeading('text-base md:text-[17px] font-semibold tracking-[-0.01em] text-espresso')}
          {event.organizer && (
            <div className="text-sm md:text-base leading-snug">
              <OrganizerPopover
                organizer={event.organizer}
                className="block max-w-full truncate font-semibold leading-snug text-left hover:underline underline-offset-2 text-sage-deep"
              />
            </div>
          )}
        </div>
        <div className="flex items-center gap-0.5 shrink-0 -mr-1.5 -mt-0.5">
          {!guest && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); toggleWishlist(event.id); }}
              aria-label={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
              aria-pressed={wishlisted}
              className="h-8 w-8 rounded-full flex items-center justify-center text-primary-text hover:bg-primary/10 transition-colors"
            >
              <Heart className={cn('h-[18px] w-[18px]', wishlisted && 'fill-current')} />
            </button>
          )}
          <button
            type="button"
            onClick={handleShare}
            aria-label={`Share ${event.title}`}
            className="h-8 w-8 rounded-full flex items-center justify-center text-primary-text hover:bg-primary/10 transition-colors"
          >
            <Forward className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>
    </div>
  );

  // Date + time on one line, venue below
  const whenWhere = (onPhoto: boolean) => (
    <div className={cn('flex flex-col gap-1 text-sm font-semibold leading-snug', onPhoto ? 'text-event-card md:text-base' : 'text-sage-deep')}>
      <div className={cn('flex items-center whitespace-nowrap', onPhoto ? 'gap-5' : 'justify-between gap-3')}>
        <span className="flex items-center gap-2">
          <Calendar06 className={cn('h-4 w-4 shrink-0', !onPhoto && 'text-primary-text')} />
          {eventDayLabel(event)}
        </span>
        <span className="flex items-center gap-2">
          <Clock01 className={cn('h-4 w-4 shrink-0', !onPhoto && 'text-primary-text')} />
          {startTime24(event.time)}
        </span>
      </div>
      <div className="flex items-center gap-2 min-w-0">
        <Marker02 className={cn('h-4 w-4 shrink-0', !onPhoto && 'text-primary-text')} />
        <span className="truncate">{venueLine(event)}</span>
      </div>
    </div>
  );

  const askAboutTicket = paid && ticketPending && !isAttending && !guest;
  const actionsBlock = (
    <>
      {/* Back from the ticket site (Figma "2 · Back on SYNC"): ask once, in place of the buttons */}
      {askAboutTicket ? (
        <div className={cn('mt-4 md:mt-5 rounded-xl border border-sage px-4 py-3.5 flex flex-col gap-2.5 text-event-card-foreground', feature ? 'bg-event-card' : 'bg-sage/20')}>
          <p className="font-display text-[15px] font-semibold text-foreground">Got your ticket?</p>
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            Mark yourself as going to join the group chat and see who else will be there.
          </p>
          <div className="flex gap-2.5">
            <Button
              variant="outline"
              className="flex-1 h-9 text-sm font-medium bg-transparent border-primary-text text-primary-text hover:bg-primary-text/5 hover:text-primary-text"
              onClick={(e) => { e.stopPropagation(); markTicketPending(false); }}
            >
              Not yet
            </Button>
            <Button
              className="flex-1 h-9 text-sm font-medium shadow-none"
              onClick={(e) => { e.stopPropagation(); markTicketPending(false); registerAttendance(); }}
            >
              I'm going
            </Button>
          </div>
          <button
            type="button"
            className="self-center text-sm font-semibold text-primary-text hover:underline underline-offset-2"
            onClick={(e) => { e.stopPropagation(); setTicketOpen(true); }}
          >
            Open the ticket site again
          </button>
        </div>
      ) : (
      /* Actions (Figma "Primary Action - Register"): secondary left, primary right, no icons */
      <div className="mt-4 md:mt-5 flex gap-2.5" onMouseLeave={disarmCancel}>
        <Button
          variant="outline"
          className={cn('flex-1 h-9 text-sm font-medium', secondaryTone)}
          onClick={(e) => { e.stopPropagation(); setDetailsOpen(true); }}
        >
          View more
        </Button>
        <Button
          variant={isAttending ? (cancelArmed ? 'destructive' : 'attend') : 'default'}
          className={cn(
              'flex-1 h-9 text-sm font-medium shadow-none',
              // On dark sage: cream to register, an outlined cream pill once you're going.
              feature && !cancelArmed && (isAttending
                ? 'bg-event-card/15 text-event-card border border-event-card/40 hover:bg-event-card/25'
                : 'bg-event-card text-sage-deep hover:bg-event-card/90'),
            )}
          onClick={handleAttend}
          onBlur={() => cancelArmed && disarmCancel()}
          disabled={isFull && !isAttending}
        >
          {primaryLabel}
        </Button>

        {isAttending && onOpenGroupChat && !feature && (
          <Button
            variant="outline"
            className="h-9 px-3"
            onClick={() => onOpenGroupChat(event)}
            title="Open group chat"
            aria-label="Open group chat"
          >
            <MessageSquare className="h-4 w-4" />
          </Button>
        )}
      </div>
      )}
      {waitlist && (
        <a
          href={waitlist.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className={cn('self-end text-xs font-medium underline underline-offset-2', feature ? 'text-event-card' : 'text-sage-deep hover:text-primary-text')}
        >
          Join the waitlist on {waitlist.platform} ↗
        </a>
      )}

      {/* Invite friends, once you're going */}
      {isAttending && !guest && !feature && (
        <div className="mt-3 flex flex-col gap-2">
          <InvitedSummary event={event} />
          <Button
            variant="outline"
            className="w-full border-2 border-primary text-primary-text bg-primary/5 hover:bg-primary/10 hover:text-primary-text"
            onClick={(e) => { e.stopPropagation(); setInviteOpen(true); }}
          >
            <UserPlus className="h-4 w-4 mr-2" />
            {getInvited(event.id).length ? 'Invite more' : 'Invite friends'}
          </Button>
        </div>
      )}

      {/* Feature card: invite a friend, whether or not you're going yet */}
      {feature && !guest && (
        <div className="mt-2.5 flex flex-col gap-2">
          {isAttending && <InvitedSummary event={event} />}
          <Button
            variant="outline"
            className={cn('w-full h-9 text-sm font-medium', secondaryTone)}
            onClick={(e) => { e.stopPropagation(); setInviteOpen(true); }}
          >
            <UserPlus className="h-4 w-4 mr-2" aria-hidden="true" />
            {getInvited(event.id).length ? 'Invite more' : 'Invite a friend'}
          </Button>
        </div>
      )}
    </>
  );

  const dialogs = (
    <>
      <SeriesDatesDialog event={event} dates={seriesDates} pattern={recurrenceLabel} open={datesOpen} onOpenChange={setDatesOpen} />
      <AttendConfirmationDialog event={event} open={confirmOpen} onOpenChange={setConfirmOpen} onEngage={cancelAutoChat} />
      <InviteFriendsDialog event={event} open={inviteOpen} onOpenChange={setInviteOpen} />
      <WaitlistDialog event={event} open={waitlistOpen} onOpenChange={setWaitlistOpen} />
      {signupAction && (
        <SignupSheet
          event={event}
          action={signupAction}
          priceLabel={price?.label}
          open={!!signupAction}
          onOpenChange={(o) => { if (!o) setSignupAction(null); }}
        />
      )}
      <TicketSheet
        event={event}
        price={price}
        open={ticketOpen}
        onOpenChange={setTicketOpen}
        onContinue={() => { markTicketPending(true); void recordTicketClickDb(event.id); setDetailsOpen(false); }}
      />
      <CancelRegistrationDialog
        event={event}
        open={cancelOpen}
        onOpenChange={(o) => { setCancelOpen(o); if (!o) disarmCancel(); }}
        onConfirm={confirmCancel}
      />

      <EventDetailsModal
        event={event}
        open={detailsOpen}
        onInvite={() => setInviteOpen(true)}
        onOpenChange={(o) => { setDetailsOpen(o); if (!o) { disarmCancel(); onDetailsClosed?.(); } }}
        isAttending={isAttending}
        cancelArmed={cancelArmed}
        onAttend={handleAttend}
        primaryLabel={primaryLabel}
        full={isFull && !isAttending}
        waitlist={waitlist}
        priceLabel={price?.label}
        onOpenGroupChat={onOpenGroupChat}
        onParticipantClick={onParticipantClick}
        guest={guest}
      />
    </>
  );

  if (layout === 'feature') {
    return (
      <div
        ref={cardRef}
        className="group bg-sage-deep text-event-card rounded-2xl shadow-[0_12px_32px_-12px_rgba(46,58,54,0.45)] hover:shadow-[0_16px_40px_-12px_rgba(46,58,54,0.55)] transition-all duration-300 overflow-hidden"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {/* The photo fills the width of the card, with everything but the buttons on it,
            like the event details screen. It grows if a long title or many labels need the room. */}
        <div className="relative flex min-h-[340px] flex-col justify-between overflow-hidden bg-espresso md:min-h-[400px] lg:min-h-[480px]">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setDetailsOpen(true); }}
            aria-label={`View details for ${event.title}`}
            className="absolute inset-0"
          >
            {event.imageUrl && (
              <img src={event.imageUrl} alt="" className="h-full w-full object-cover" onError={standInPhoto} />
            )}
          </button>
          <div className="pointer-events-none relative flex flex-wrap items-center gap-2 p-3 md:p-5 [&>button]:pointer-events-auto [&>span]:shrink-0 [&>span]:whitespace-nowrap">
            {repeatPill('h-7 px-3 bg-event-card text-primary-text hover:bg-blush')}
            {vibePill}
            {inclusivityPills}
            {pricePill}
          </div>
          {/* The dark fade belongs to the text, so cream stays readable on a bright photo. */}
          <div className="pointer-events-none relative flex flex-col items-start bg-gradient-to-t from-espresso/90 via-espresso/75 via-65% to-transparent px-4 pb-4 pt-20 text-event-card md:px-6 md:pb-5">
            {titleHeading('pointer-events-auto text-xl md:text-2xl font-light tracking-[0.015em]')}
            {event.organizer && (
              <div className="pointer-events-auto mt-0.5 text-sm leading-snug md:text-base">
                <OrganizerPopover
                  organizer={event.organizer}
                  className="text-left font-semibold leading-snug text-event-card underline-offset-2 hover:underline"
                />
              </div>
            )}
            <div className="mt-2 w-full">{whenWhere(true)}</div>
          </div>
        </div>
        <div className="px-4 pb-4 md:px-6 md:pb-5">
          {actionsBlock}
        </div>
        {dialogs}
      </div>
    );
  }

  return (
    <div
      ref={cardRef}
      className={cn(
        'group bg-event-card text-event-card-foreground rounded-2xl shadow-card hover:shadow-card-hover transition-all duration-300 overflow-hidden',
        'flex h-full flex-col',
      )}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Image / attendee photo carousel */}
      <EventPhotoCarousel
        eventId={event.id}
        fallbackUrl={event.imageUrl}
        alt={event.title}
        // Out of the flow, so a tall image never makes the row taller.
        className={cn(
          'shrink-0',
          fillHeight && 'grow [&>img]:absolute [&>img]:inset-0',
          // Room for the second line of pills under the photo credit, and for a third where one may be
          // needed: all three pills, or two beside a long price on the smallest phones.
          inclusivityCount > 0 && '[&_[data-credit]]:bottom-[84px]',
          (inclusivityCount > 2 || (inclusivityCount === 2 && (price?.label.length ?? 0) > 8)) &&
            '[&_[data-credit]]:bottom-[118px] [&_[data-top]]:top-3',
        )}
      >
        {/* No top pills: listing source, partner status and category are not shown on the card.
            Partners surface through the Featured section and carousel order; category is implied
            by the interest filter (onboarding or the sticky bar). */}

        {imagePills}
      </EventPhotoCarousel>

      {/* Content: matches the Figma "event card template" (Default variant) */}
      <div className={cn('flex flex-col p-5 md:p-6', !fillHeight && 'grow')}>
        {/* Keeps room for the "Weekly" line and a two-line title and description, so cards are the same height and any
            space left over falls between the description and the date. */}
        <div
          className="flex grow flex-col gap-3 md:gap-4 min-h-[calc(154px+var(--extra))] md:min-h-[calc(166px+var(--extra))]"
          style={{ '--extra': hasPeopleRow ? '36px' : '0px' } as React.CSSProperties}
        >
          {titleBlock}

          {/* Attendees + familiar faces (no counts: organiser-only, V2) */}
          {hasPeopleRow && (
            <div className="flex items-center gap-3 flex-wrap">
              <ParticipantAvatars
                participants={event.participants}
                maxVisible={4}
                avatarClassName="w-6 h-6 border border-sage"
                onParticipantClick={onParticipantClick}
              />
              {familiarCount > 0 && (
                <span className="inline-flex items-center h-6 px-2.5 rounded-full border border-sage-deep bg-sage/20 text-xs font-semibold text-sage-deep">
                  {familiarCount} familiar {familiarCount === 1 ? 'face' : 'faces'}
                </span>
              )}
              {isFull && (
                <span className="ml-auto px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide bg-blush text-primary-text">Full</span>
              )}
            </div>
          )}

          <p className="text-sm md:text-[15px] leading-relaxed text-foreground line-clamp-2">
            {event.description}
          </p>
        </div>

        <div className="mt-3 md:mt-4">{whenWhere(false)}</div>

        {actionsBlock}
      </div>

      {dialogs}
    </div>
  );
};

export default EventCard;
