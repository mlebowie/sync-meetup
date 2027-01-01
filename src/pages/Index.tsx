import { useState, useEffect, useRef } from 'react';
import Header from '@/components/Header';
import FeedBackdrop from '@/components/FeedBackdrop';
import Hero from '@/components/Hero';
import ParticipantProfileDialog from '@/components/ParticipantProfileDialog';
import EventGroupChatDialog from '@/components/EventGroupChatDialog';
import DirectMessagesDialog from '@/components/DirectMessagesDialog';
import MomentumPanel from '@/components/MomentumPanel';
import SuggestEventSection from '@/components/SuggestEventSection';
import ActivityFeed from '@/components/ActivityFeed';

import PostEventReflectionDialog from '@/components/PostEventReflectionDialog';
import { useBeenToAnEvent } from '@/hooks/useBeenToAnEvent';
import SpotlightSection from '@/components/SpotlightSection';
import WeeklyEmailCard from '@/components/WeeklyEmailCard';
import { useHomeSections, sectionsAfter, type SectionAnchor } from '@/lib/homeSections';
import { useEventRatings } from '@/context/EventRatingContext';
import { dueReflections, timeLeftLabel, useConnectionsDb } from '@/lib/connectionsDb';
import GuestLanding from '@/components/GuestLanding';
import SharedEventOpener from '@/components/SharedEventOpener';
import FeedSetupBanner from '@/components/FeedSetupBanner';
import AboutYouBanner from '@/components/AboutYouBanner';
import HomeTour from '@/components/HomeTour';
import MemberStartSection from '@/components/MemberStartSection';
import RecommendedSection from '@/components/RecommendedSection';
import HomeFilterBar from '@/components/HomeFilterBar';
import RelatedCategoriesSection from '@/components/RelatedCategoriesSection';
import { recordFilterView } from '@/lib/interestNudge';
import FriendsLoveSection from '@/components/FriendsLoveSection';
import PopularTrendingSection from '@/components/PopularTrendingSection';
import FeaturedPartnerSection from '@/components/FeaturedPartnerSection';
import JustAddedSection from '@/components/JustAddedSection';
import FeedbackDialog from '@/components/FeedbackDialog';
import { useEvents } from '@/context/EventsContext';
import { Event, Participant } from '@/types/event';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Instagram, Linkedin, Mail, MessageCircle } from 'lucide-react';
import syncWordmark from '@/assets/sync-wordmark-ruby.svg';
import { useActivityHistory } from '@/context/ActivityHistoryContext';
import { getUserProfile, saveUserProfile } from '@/lib/userProfile';
import { DEFAULT_FEED_FILTERS, FeedFilters } from '@/lib/feedFilters';
import { getReflectionCandidate } from '@/lib/reflection';
import { loadTagLinkNotice } from '@/lib/tagLinkNotice';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import InstallSyncButton from '@/components/InstallSyncButton';
import { secondaryCta } from '@/lib/ctaStyles';
import { useSearch } from '@/context/SearchContext';
import { useAttending } from '@/context/AttendingContext';
import EventCard from '@/components/EventCard';
import { getPendingIntent } from '@/lib/pendingIntent';
import { setTicketPending, useTicketPendingIds } from '@/lib/ticketing';
import { startOfDay } from 'date-fns';

const Index = () => {
  const { toast } = useToast();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const { history, tags } = useActivityHistory();
  const { isAttending: isAttendingFn } = useAttending();
  // Re-read the local profile when it changes, e.g. right after a Google sign-in
  // lands back here and AuthProfileSync creates it.
  const [, setProfileVersion] = useState(0);
  const profile = getUserProfile();
  const isGuest = !profile;
  const { allEvents: events } = useEvents();
  // Sections added in /curate, each placed after one of the built-in sections below.
  const { sections: homeSections } = useHomeSections();
  // Just signed up from an event? Pin it at the top so its card can finish the
  // action (register, tickets, waitlist), even if it isn't in the new feed.
  const [resumeEventId] = useState(() => getPendingIntent()?.eventId ?? null);
  const resumeEvent = resumeEventId ? events.find(e => e.id === resumeEventId) ?? null : null;

  // Back from a ticket site (even after the browser reloaded SYNC): bring those
  // events to the top, where their card asks "Got your ticket?". An event stays
  // for this visit once shown, so the confirmation after "I'm going" isn't cut
  // off; "Not yet" takes it away.
  // From the reminder email (/?ticket=<id>): bring that event's "Got your ticket?" card to the top,
  // on whichever device the email is opened.
  const [ticketParams, setTicketParams] = useSearchParams();
  const ticketLink = ticketParams.get('ticket');
  useEffect(() => {
    if (!ticketLink) return;
    if (!isAttendingFn(ticketLink)) setTicketPending(ticketLink, true);
    const next = new URLSearchParams(ticketParams);
    next.delete('ticket');
    setTicketParams(next, { replace: true });
  }, [ticketLink, ticketParams, setTicketParams, isAttendingFn]);
  const ticketPendingIds = useTicketPendingIds();
  const [ticketShownIds, setTicketShownIds] = useState<string[]>([]);
  useEffect(() => {
    setTicketShownIds(shown => {
      const added = ticketPendingIds.filter(id => !shown.includes(id));
      return added.length ? [...added, ...shown] : shown;
    });
  }, [ticketPendingIds]);
  const today = startOfDay(new Date());
  const ticketResumeEvents = ticketShownIds
    .filter(id => id !== resumeEventId)
    .filter(id => ticketPendingIds.includes(id) || isAttendingFn(id))
    .map(id => events.find(e => e.id === id))
    .filter((e): e is Event => !!e && e.date >= today);

  // After a reload the browser may put the page back where it was scrolled:
  // start at the top once, so the returning card is the first thing in view.
  const scrolledForTickets = useRef(false);
  const hasTicketResume = ticketResumeEvents.length > 0;
  useEffect(() => {
    if (!hasTicketResume || scrolledForTickets.current) return;
    scrolledForTickets.current = true;
    if (document.visibilityState === 'visible') window.scrollTo({ top: 0 });
  }, [hasTicketResume]);

  // Safety net: back from Google sign-in on the home page (if /signup isn't an
  // allowed redirect) with no interests yet — interests are required, so ask now.
  const navigateHome = useNavigate();
  useEffect(() => {
    if (resumeEventId && profile && profile.interests.length === 0) {
      navigateHome('/signup?via=google', { replace: true });
    }
  }, [resumeEventId, profile, navigateHome]);

  // One set of filters for the whole feed, edited from the pinned bar.
  const [feedFilters, setFeedFilters] = useState<FeedFilters>(DEFAULT_FEED_FILTERS);
  const [profileInterests, setProfileInterests] = useState<string[]>(profile?.interests ?? []);
  // Filtering by an interest you didn't pick counts towards offering to add it.
  useEffect(() => {
    if (feedFilters.interests.length) recordFilterView(feedFilters.interests, profileInterests);
  }, [feedFilters.interests, profileInterests]);

  useEffect(() => {
    const onProfileChanged = () => {
      setProfileVersion(v => v + 1);
      setProfileInterests(getUserProfile()?.interests ?? []);
    };
    window.addEventListener('sync:profile-changed', onProfileChanged);
    return () => window.removeEventListener('sync:profile-changed', onProfileChanged);
  }, []);
  const barInterestsRef = useRef<HTMLDivElement>(null);
  const barInclusivityRef = useRef<HTMLDivElement>(null);

  const saveInterests = (ids: string[]) => {
    const current = getUserProfile();
    if (!current) return;
    const next = [...current.interests, ...ids.filter(id => !current.interests.includes(id))];
    saveUserProfile({ ...current, interests: next });
    setProfileInterests(next);
    toast({ title: 'Saved to your interests', description: 'They now show in your feed by default.' });
  };

  const [searchParams, setSearchParams] = useSearchParams();
  const { setQuery } = useSearch();

  // "Attend your first/next event" from the Connections page (?find=event): open the home feed at the event picks.
  useEffect(() => {
    if (searchParams.get('find') !== 'event') return;
    setSearchParams({}, { replace: true });
    const t = setTimeout(() => {
      const target = document.getElementById('first-event') ?? document.getElementById('upcoming');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 400);
    return () => clearTimeout(t);
  }, [searchParams, setSearchParams]);

  // Messages opened from the bottom bar on another page (?messages=1).
  useEffect(() => {
    if (searchParams.get('messages') !== '1') return;
    // ?with=<id>: straight into the chat with that connection (from a "Make plans" reminder).
    setDmInitialId(searchParams.get('with'));
    // &met=<event title>: opened after tagging, so the list shows the people met there.
    setDmMetAt(searchParams.get('met'));
    setDmOpen(true);
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  // Pick up a search handed off in the address (?q=...). Links that name an event (?event=...) open
  // that event's details instead (SharedEventOpener).
  useEffect(() => {
    const q = searchParams.get('q');
    if (q == null || searchParams.get('event')) return;
    setQuery(q);
    const t = setTimeout(() => {
      document.getElementById('upcoming')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 400);
    setSearchParams({}, { replace: true });
    return () => clearTimeout(t);
  }, [searchParams, setSearchParams, setQuery]);

  const [profileParticipant, setProfileParticipant] = useState<Participant | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [groupChatEvent, setGroupChatEvent] = useState<Event | null>(null);
  const [groupChatOpen, setGroupChatOpen] = useState(false);
  const [dmOpen, setDmOpen] = useState(false);
  const [dmInitialId, setDmInitialId] = useState<string | null>(null);
  const [dmMetAt, setDmMetAt] = useState<string | null>(null);
  // Kept while the dialog is open: saving the rating and tags ends the reminder, but the photo step still needs the event.
  const [reflecting, setReflecting] = useState<{ event: Event; startAt: 'rate' | 'pick' } | null>(null);
  const { myRating } = useEventRatings();
  const beenToAnEvent = useBeenToAnEvent();

  // The most recent past event becomes the post-event reflection prompt.
  const latestPast = getReflectionCandidate(history, profile);
  const reflectionEvent: Event | null = latestPast
    ? {
        id: latestPast.eventId,
        title: latestPast.title,
        description: '',
        date: latestPast.date,
        time: '',
        location: '',
        imageUrl: '',
        source: 'meetup',
                vibe: 'social',
        groupSize: 'medium',
        maxParticipants: 0,
        currentParticipants: latestPast.coAttendeeIds.length,
        participants: latestPast.coAttendeeIds
          .map(id => events.flatMap(e => e.participants).find(p => p.id === id))
          .filter(Boolean) as Participant[],
        category: latestPast.category,
        tags: [],
      }
    : null;

  const localAlreadyTagged = latestPast ? tags.some(t => t.eventId === latestPast.eventId) : false;

  // Signed-in members: the live event whose 72 hours are open and that they haven't both rated and
  // tagged people from yet (the one closing soonest). It replaces the on-device prompt.
  const db = useConnectionsDb();
  const due = db.userId ? dueReflections(db, id => !!myRating(id))[0] ?? null : null;
  const dueEvent = due ? db.events.get(due.eventId) ?? events.find(e => e.id === due.eventId) ?? null : null;
  // "Tag people" from a reminder email (/?tag=<event id>). Kept for this tab until the member is
  // signed in and their tagging windows have loaded, so it also works after logging in.
  const [linkTagId, setLinkTagId] = useState<string | null>(() => {
    const fromUrl = new URLSearchParams(window.location.search).get('tag');
    try {
      if (fromUrl) window.sessionStorage.setItem('sync.pendingTag', fromUrl);
      return fromUrl ?? window.sessionStorage.getItem('sync.pendingTag');
    } catch {
      return fromUrl;
    }
  });
  const linkWindow = linkTagId && db.ready ? db.toTag.find(t => t.eventId === linkTagId) ?? null : null;
  const linkEvent = linkWindow ? db.events.get(linkWindow.eventId) ?? null : null;
  useEffect(() => {
    if (!linkTagId || !db.userId || !db.ready) return;
    try { window.sessionStorage.removeItem('sync.pendingTag'); } catch { /* storage blocked */ }
    if (searchParams.has('tag')) {
      const next = new URLSearchParams(searchParams);
      next.delete('tag');
      setSearchParams(next, { replace: true });
    }
    if (linkEvent) {
      // Straight to tagging once it is rated; otherwise the rating first, with Skip leading to tagging.
      setReflecting({ event: linkEvent, startAt: myRating(linkEvent.id) ? 'pick' : 'rate' });
    } else {
      // Window not open yet, closed, or not on this event's list: say which, then the home page.
      const eventId = linkTagId;
      setLinkTagId(null);
      void loadTagLinkNotice(eventId).then(notice => toast({ ...notice, duration: 10000 }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkTagId, db.userId, db.ready, linkEvent]);

  const cardEvent: Event | null = db.userId ? linkEvent ?? dueEvent : reflectionEvent;
  const cardWindow = linkEvent ? linkWindow : due;
  // What is left to do for the event on the card.
  const askRating = !cardEvent || !myRating(cardEvent.id);
  const askTags = !due || linkEvent ? true : due.needsTags;
  const alreadyTagged = db.userId ? false : localAlreadyTagged;

  // One-time nudge to reflect on the most recent past event.
  useEffect(() => {
    if (isGuest) return;
    if (!latestPast || db.userId) return; // signed-in members get the card below instead
    if (alreadyTagged) return;
    const key = `reflected-${latestPast.eventId}`;
    if (typeof window !== 'undefined' && !window.sessionStorage.getItem(key)) {
      window.sessionStorage.setItem(key, '1');
      const t = setTimeout(() => {
        toast({
          title: `How was ${latestPast.title}?`,
          description: 'Tag the people you clicked with. Only mutual tags unlock DMs.',
        });
      }, 1200);
      return () => clearTimeout(t);
    }
  }, [latestPast, toast, isGuest, alreadyTagged, db.userId]);

  const handleAttend = (eventId: string) => {
    const event = events.find(e => e.id === eventId);
    // EventCard toggles the attending store before calling this, so the value
    // read here is the pre-toggle one. Cancelling shows its own message from the card.
    if (!event || isAttendingFn(eventId)) return;
    toast({
      title: "You're in. See you there.",
      description: `Locked in for "${event.title}". Group chat opens before it starts.`,
    });
  };

  const handleParticipantClick = (p: Participant) => {
    setProfileParticipant(p);
    setProfileOpen(true);
  };

  const handleOpenGroupChat = (event: Event) => {
    setGroupChatEvent(event);
    setGroupChatOpen(true);
  };

  const handleOpenDM = (participantId: string, metAtEventTitle?: string) => {
    setDmInitialId(participantId);
    setDmMetAt(metAtEventTitle ?? null);
    setDmOpen(true);
  };

  const addedSections = (anchor: SectionAnchor) =>
    sectionsAfter(homeSections, anchor).map(section => (
      <SpotlightSection
        key={section.id}
        spotlight={section}
        profileInterests={profileInterests}
        onAttend={handleAttend}
        onParticipantClick={handleParticipantClick}
        onOpenGroupChat={handleOpenGroupChat}
      />
    ));

  return (
    <div className={isGuest ? 'min-h-screen bg-background' : 'min-h-screen'}>
      <Header onOpenMessages={() => { setDmInitialId(null); setDmMetAt(null); setDmOpen(true); }} />
      <SharedEventOpener
        guest={isGuest}
        onAttend={handleAttend}
        onParticipantClick={handleParticipantClick}
        onOpenGroupChat={isGuest ? undefined : handleOpenGroupChat}
      />

      {isGuest ? (
        <>
          <Hero />
          <GuestLanding
            onAttend={handleAttend}
            onParticipantClick={handleParticipantClick}
          />
        </>
      ) : (
        <div className="feed-night">
          <FeedBackdrop />
          {/* 1) Rate the event and tag who you clicked with, while the 72 hours after it are open */}
          {cardEvent && !alreadyTagged && (
            <section className="py-6">
              <div className="container px-4 md:px-6">
                <div className="max-w-5xl mx-auto rounded-2xl bg-event-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-lg font-light tracking-[0.015em] text-foreground">
                      {askRating ? `How was ${cardEvent.title}?` : `Who did you click with at ${cardEvent.title}?`}
                    </h3>
                    <p className="text-sm text-muted-foreground mt-1">
                      {!askTags ? 'Rate it and write a short review.' : askRating ? "Rate it and tag up to 3 people you'd like to see again." : "Tag up to 3 people you'd like to see again."}
                      {cardWindow && <span className="font-medium text-primary-text"> {timeLeftLabel(cardWindow.closesAt)}.</span>}
                    </p>
                  </div>
                  <Button className="h-12 rounded-full px-6 text-base font-normal shrink-0" onClick={() => setReflecting({ event: cardEvent, startAt: askRating ? 'rate' : 'pick' })}>
                    {!askTags ? 'Rate it' : askRating ? 'Rate and tag' : 'Tag people'}
                  </Button>
                </div>
              </div>
            </section>
          )}

          {/* 2) Event picks for your week: ask once to turn on the Monday event picks email (opt-in; hidden once on or dismissed) */}
          <WeeklyEmailCard />

          {/* 3) Where you left off: back from a ticket site, or the event picked before signing up */}
          {ticketResumeEvents.length > 0 && (
            <section className="pt-6" aria-labelledby="ticket-resume-title">
              <div className="container px-4 md:px-6">
                <h2 id="ticket-resume-title" className="text-lg md:text-xl font-light tracking-[0.015em] text-foreground mb-3">
                  Picking up where you left off
                </h2>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 max-w-5xl">
                  {ticketResumeEvents.map(event => (
                    <EventCard
                      key={event.id}
                      event={event}
                      onAttend={handleAttend}
                      onParticipantClick={handleParticipantClick}
                      onOpenGroupChat={handleOpenGroupChat}
                    />
                  ))}
                </div>
              </div>
            </section>
          )}

          {resumeEvent && (
            <section className="pt-6" aria-labelledby="resume-event-title">
              <div className="container px-4 md:px-6">
                <div className="max-w-md">
                  <h2 id="resume-event-title" className="text-lg md:text-xl font-light tracking-[0.015em] text-foreground mb-3">
                    The event you picked
                  </h2>
                  <EventCard
                    event={resumeEvent}
                    onAttend={handleAttend}
                    onParticipantClick={handleParticipantClick}
                    onOpenGroupChat={handleOpenGroupChat}
                  />
                </div>
              </div>
            </section>
          )}

          {/* 0) First-run tutorial banner: only until the member's first event */}
          {!beenToAnEvent && <FeedSetupBanner interests={profileInterests} />}
          <AboutYouBanner feedBannerPossible={!beenToAnEvent} />
          <HomeTour />

          {/* Sections added in /curate can sit before Happening today, or after any built-in section */}
          {addedSections('start')}

          {/* 4) Happening today (or a first event for new members), with a random pick */}
          <MemberStartSection
            profileInterests={profileInterests}
            onAttend={handleAttend}
            onParticipantClick={handleParticipantClick}
            onOpenGroupChat={handleOpenGroupChat}
          />
          {addedSections('member-start')}

          {/* Filter bar for the whole feed, pinned under the header from the community partners down */}
          <HomeFilterBar
            value={feedFilters}
            onChange={setFeedFilters}
            profileInterests={profileInterests}
            onSaveInterests={saveInterests}
            interestsRef={barInterestsRef}
            inclusivityRef={barInclusivityRef}
          />

          {/* 5) Community partners: a card for each; the bar narrows the events of the one picked */}
          <FeaturedPartnerSection
            filters={feedFilters}
            onAttend={handleAttend}
            onParticipantClick={handleParticipantClick}
            onOpenGroupChat={handleOpenGroupChat}
          />

          {/* 6) Sections added in /curate (such as Get Race Ready!) after the community partners */}
          {addedSections('partners')}

          {/* 7) Build a new habit: recurring events where the people you follow show up: about people, so not filtered */}
          <FriendsLoveSection
            interests={profileInterests}
            onAttend={handleAttend}
            onParticipantClick={handleParticipantClick}
            onOpenGroupChat={handleOpenGroupChat}
          />
          {addedSections('friends-love')}

          {/* Thin week for these interests: the nearest interests that have events */}
          <RelatedCategoriesSection
            filters={feedFilters}
            profileInterests={profileInterests}
            onChange={setFeedFilters}
            onAttend={handleAttend}
            onParticipantClick={handleParticipantClick}
            onOpenGroupChat={handleOpenGroupChat}
          />

          {/* 8) Recommended for you: filtered, ranked by familiar faces */}
          <RecommendedSection
            filters={feedFilters}
            profileInterests={profileInterests}
            onAttend={handleAttend}
            onParticipantClick={handleParticipantClick}
            onOpenGroupChat={handleOpenGroupChat}
          />
          {addedSections('recommended')}

          {/* Just added: events published in the last 24 hours, for returning members */}
          <JustAddedSection
            profileInterests={profileInterests}
            onAttend={handleAttend}
            onParticipantClick={handleParticipantClick}
            onOpenGroupChat={handleOpenGroupChat}
          />
          {addedSections('just-added')}

          {/* 9) Popular & Trending: most popular within the filter */}
          <PopularTrendingSection
            interests={profileInterests}
            feedFilters={feedFilters}
            onAttend={handleAttend}
            onParticipantClick={handleParticipantClick}
            onOpenGroupChat={handleOpenGroupChat}
          />
          {addedSections('popular')}

          {/* Bottom: suggest an event, momentum, activity, crews */}
          <SuggestEventSection />
          <MomentumPanel />
          <ActivityFeed />

          {/* Desktop only: tablets and phones open messages from the bottom bar instead. */}
          <Button
            variant="hero"
            size="icon"
            className="fixed bottom-6 right-6 z-40 hidden h-12 w-12 rounded-full shadow-lg lg:inline-flex"
            onClick={() => { setDmInitialId(null); setDmMetAt(null); setDmOpen(true); }}
            title="Direct messages"
          >
            <MessageCircle className="h-5 w-5" />
          </Button>
        </div>
      )}


      <ParticipantProfileDialog
        participant={profileParticipant}
        open={profileOpen}
        onOpenChange={setProfileOpen}
        onOpenDM={handleOpenDM}
      />
      <EventGroupChatDialog
        event={groupChatEvent}
        open={groupChatOpen}
        onOpenChange={setGroupChatOpen}
      />
      <DirectMessagesDialog
        open={dmOpen}
        onOpenChange={setDmOpen}
        initialPartnerId={dmInitialId}
        metAtEventTitle={dmMetAt}
      />
      <PostEventReflectionDialog
        event={reflecting?.event ?? null}
        open={!!reflecting}
        onOpenChange={open => {
          if (open) return;
          setReflecting(null);
          setLinkTagId(null);
        }}
        onOpenDM={handleOpenDM}
        startAt={reflecting?.startAt}
      />

      <footer className={`py-8 mt-12 ${isGuest ? 'bg-secondary/50' : 'bg-secondary'}`}>
        <div className="container px-4 md:px-6 text-center">
          <div className="flex items-center justify-center mb-4">
            <img src={syncWordmark} alt="SYNC" className="h-8 w-auto" />
          </div>
          <p className="text-sm text-muted-foreground">
            Less searching. More belonging.
          </p>
          <div className="mt-4 flex items-center justify-center gap-2">
            {[
              { href: 'https://www.linkedin.com/company/sync-find-your-people', label: 'SYNC on LinkedIn', Icon: Linkedin },
              { href: 'https://www.instagram.com/syncfindyourpeople', label: 'SYNC on Instagram', Icon: Instagram },
              { href: 'mailto:hello@mail.sync-meetup.app', label: 'Email SYNC', Icon: Mail },
            ].map(({ href, label, Icon }) => (
              <a
                key={href}
                href={href}
                {...(href.startsWith('mailto:') ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
                aria-label={label}
                title={label}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full text-primary-text hover:bg-primary-text/10 hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icon className="h-5 w-5" strokeWidth={1.75} />
              </a>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setFeedbackOpen(true)}
            className="mx-auto mt-1 inline-flex min-h-11 items-center rounded px-3 text-sm font-medium text-primary-text hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Send feedback
          </button>
          <Link
            to="/privacy"
            className="mx-auto inline-flex min-h-11 items-center rounded px-3 text-sm font-medium text-primary-text hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Privacy policy
          </Link>
          <InstallSyncButton className={secondaryCta} />
          <p className="text-xs text-muted-foreground mt-2">
            © 2026 SYNC. All rights reserved.
          </p>
        </div>
      </footer>
      <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
    </div>
  );
};

export default Index;
