import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Camera } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { TypeaheadSelect } from '@/components/TypeaheadSelect';
import { useToast } from '@/hooks/use-toast';
import { primaryCta, secondaryLink } from '@/lib/ctaStyles';
import { cn } from '@/lib/utils';
import { ONBOARDING_INTERESTS, getUserProfile, saveUserProfile } from '@/lib/userProfile';
import { NATIONALITIES, neighbourhoodOptions } from '@/lib/onboardingData';
import { prepareProfilePhoto } from '@/lib/profilePhoto';
import {
  CheckinOnboardingEvent,
  fetchPendingCheckinOnboarding,
  finishCheckinOnboarding,
  hoursLeftToTag,
  missingDetails,
  whenLabel,
} from '@/lib/checkinOnboarding';

const MIN_INTERESTS = 3;
const MAX_INTERESTS = 5;
const TOTAL_STEPS = 6;

type Step = 'welcome' | 'discover' | 'showUp' | 'connect' | 'interests' | 'details' | 'done';
const ORDER: Step[] = ['welcome', 'discover', 'showUp', 'connect', 'interests', 'details', 'done'];

/**
 * Post-event onboarding (/welcome) for people who joined SYNC at a live check-in and so skipped
 * the full onboarding. Shown the first time they open SYNC after that event ends: how SYNC works,
 * their interests, the profile details still missing, then back to tag the people they met.
 * /welcome?step=details opens only the missing-details step, from the Home banner.
 */
const WelcomeBack = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [searchParams] = useSearchParams();
  const detailsOnly = searchParams.get('step') === 'details';
  const [ev, setEv] = useState<CheckinOnboardingEvent | null | undefined>(undefined);
  const [step, setStep] = useState<Step>(detailsOnly ? 'details' : 'welcome');

  const profile = getUserProfile();
  const [interests, setInterests] = useState<string[]>(() => profile?.interests ?? []);
  const [nationality, setNationality] = useState(() => profile?.nationality ?? '');
  const [neighborhood, setNeighborhood] = useState(() => profile?.neighborhood ?? '');
  const [photo, setPhoto] = useState<string | undefined>(() => profile?.photo);
  // Asked once, from what was missing when the tour opened, so a field doesn't vanish as it's filled.
  const [needs] = useState(() => missingDetails(profile ?? {}));
  const fileRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (detailsOnly) return;
    void fetchPendingCheckinOnboarding().then(setEv);
  }, [detailsOnly]);

  // Reaching the last step finishes the tour, even if they close the app there.
  const finishedRef = useRef(false);
  useEffect(() => {
    if (step !== 'done' || finishedRef.current) return;
    finishedRef.current = true;
    void finishCheckinOnboarding();
  }, [step]);

  // Each step starts at the top, with focus on its heading for screen readers.
  useEffect(() => {
    window.scrollTo({ top: 0 });
    if (step !== 'welcome') headingRef.current?.focus();
  }, [step]);

  if (!profile) return <Navigate to="/" replace />;
  if (detailsOnly && !(needs.photo || needs.nationality || needs.neighborhood)) return <Navigate to="/" replace />;
  if (!detailsOnly && ev === undefined) return <main className="min-h-screen bg-background" aria-busy="true" />;
  if (!detailsOnly && !ev) return <Navigate to="/" replace />;

  const go = (to: Step) => setStep(to);
  const next = () => go(ORDER[ORDER.indexOf(step) + 1]);
  const back = () => go(ORDER[Math.max(0, ORDER.indexOf(step) - 1)]);
  const stepNumber = ORDER.indexOf(step); // welcome = 0, done = 6

  // The tour won't come back; any missing details are left to the Home banner.
  const later = async () => {
    await finishCheckinOnboarding();
    navigate('/', { replace: true });
  };

  const toggleInterest = (id: string) =>
    setInterests((prev) => {
      if (prev.includes(id)) return prev.filter((v) => v !== id);
      if (prev.length >= MAX_INTERESTS) {
        toast({ title: 'Choose up to five', description: 'Remove one interest before adding another.' });
        return prev;
      }
      return [...prev, id];
    });

  const save = (changes: Partial<typeof profile>) => {
    const current = getUserProfile();
    if (!current) return;
    saveUserProfile({ ...current, ...changes }); // also saves to the account
    window.dispatchEvent(new Event('sync:profile-changed'));
  };

  const saveInterests = () => {
    if (interests.length < MIN_INTERESTS) return;
    save({ interests });
    next();
  };

  const saveDetails = () => {
    save({
      photo,
      nationality: nationality.trim().slice(0, 60),
      neighborhood: neighborhood.trim().slice(0, 80),
    });
    if (detailsOnly) {
      toast({ title: 'Profile updated' });
      navigate('/', { replace: true });
    } else next();
  };
  const skipDetails = () => (detailsOnly ? navigate('/', { replace: true }) : next());

  const handlePhoto = async (file?: File) => {
    if (!file) return;
    try {
      setPhoto(await prepareProfilePhoto(file));
    } catch {
      toast({ title: "Couldn't read that photo", description: 'Try a JPEG or PNG photo instead.', variant: 'destructive' });
    }
  };

  const finish = (to: string) => navigate(to, { replace: true });

  const hoursLeft = ev ? hoursLeftToTag(ev.tagUntil) : 0;
  const firstName = profile.firstName && profile.firstName !== 'Friend' ? profile.firstName : '';
  const shortTitle = ev && ev.title.length <= 40 ? ev.title : 'the event';
  const needsAnyDetail = needs.photo || needs.nationality || needs.neighborhood;
  const interestNames = ONBOARDING_INTERESTS.filter((i) => interests.includes(i.id)).map((i) => i.label);

  const heading = (text: string) => (
    <h1
      ref={headingRef}
      tabIndex={-1}
      className="font-display text-[28px] font-bold leading-9 text-primary-text outline-none"
    >
      {text}
    </h1>
  );

  if (step === 'welcome' && ev) {
    return (
      <Shell>
        <section className="flex flex-col gap-2 rounded-[20px] bg-event-card p-5 shadow-card" aria-label="Your check-in">
          <p className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#586A66] px-2.5 py-1 text-xs font-semibold text-[#FFF5E8]">Checked in</span>
            <span className="text-sm text-[#586A66]">{whenLabel(ev.startsAt)}</span>
          </p>
          <p className="text-[19px] font-bold leading-[26px] text-primary-text">{ev.title}</p>
          <p className="text-sm text-[#586A66]">
            {[ev.venueName, ev.organizerName && `by ${ev.organizerName}`].filter(Boolean).join(' · ')}
            {ev.checkedInCount > 1 ? `${ev.venueName || ev.organizerName ? ' · ' : ''}${ev.checkedInCount} people checked in` : ''}
          </p>
        </section>

        <h1 className="font-display text-[32px] font-bold leading-10 text-primary-text">
          Good to see you there{firstName ? `, ${firstName}` : ''}
        </h1>
        <p className="text-base leading-[26px] text-muted-foreground">
          You joined SYNC in a hurry at check-in. Take two minutes to see how it works and fill in a few details, so we
          can show you the right events and people.
        </p>

        <Footer>
          <button type="button" onClick={next} className={cn(primaryCta, 'items-center justify-center rounded-full font-bold')}>
            Show me how it works
          </button>
          <button type="button" onClick={later} className={secondaryLink}>
            Later
          </button>
          <p className="text-center text-xs text-muted-foreground">About 2 minutes · 6 short steps</p>
        </Footer>
      </Shell>
    );
  }

  const topBar = detailsOnly ? (
    <div className="flex min-h-11 items-center">
      <button type="button" onClick={skipDetails} className="min-h-11 text-[15px] font-semibold text-[#974B35]">
        Back
      </button>
    </div>
  ) : (
    <>
      <div className="flex min-h-11 items-center justify-between">
        {step !== 'done' ? (
          <button type="button" onClick={back} className="min-h-11 text-[15px] font-semibold text-primary-text">
            Back
          </button>
        ) : (
          <span />
        )}
        <span className="text-[13px] text-muted-foreground">
          Step {stepNumber} of {TOTAL_STEPS}
        </span>
        {['discover', 'showUp', 'connect'].includes(step) ? (
          <button type="button" onClick={() => go('interests')} className="min-h-11 text-[15px] font-semibold text-primary-text">
            Skip tour
          </button>
        ) : (
          <span className="w-10" />
        )}
      </div>
      <div className="grid grid-cols-6 gap-1.5" aria-hidden="true">
        {Array.from({ length: TOTAL_STEPS }, (_, i) => (
          <div key={i} className={cn('h-1 rounded-full', i < stepNumber ? 'bg-primary' : 'bg-[#ECE7DC]')} />
        ))}
      </div>
    </>
  );

  const nextButton = (
    <Footer>
      <button type="button" onClick={next} className={cn(primaryCta, 'items-center justify-center rounded-full font-bold')}>
        Next
      </button>
    </Footer>
  );

  if (step === 'discover') {
    return (
      <Shell>
        {topBar}
        <Panel>
          <div className="flex gap-2" aria-hidden="true">
            <Pill>Chill</Pill>
            <Pill on>Social</Pill>
            <Pill>Lively</Pill>
          </div>
          <div className="rounded-2xl bg-event-card p-4 shadow-card">
            <p className="text-[17px] font-bold text-primary-text">An event picked for you</p>
            <p className="text-[13px] text-[#586A66]">Saturday 10:00 · Near you in Porto</p>
            <span className="mt-2 inline-block rounded-full border border-[#586A66] bg-[#ECE7DC] px-2.5 py-1 text-xs font-semibold text-[#586A66]">
              Familiar Faces · 2 you’ve met
            </span>
          </div>
        </Panel>
        {heading('A short list, not an endless feed')}
        <p className="text-base leading-[26px] text-muted-foreground">
          Each week we pick free and low-cost events in Porto that match your interests. Filter by vibe, from chill to
          lively, and see when people you’ve already met are going.
        </p>
        {nextButton}
      </Shell>
    );
  }

  if (step === 'showUp') {
    return (
      <Shell>
        {topBar}
        <Panel>
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-event-card p-4 shadow-card">
            <div>
              <p className="text-xs font-semibold text-[#586A66]">Before</p>
              <p className="text-base font-bold text-primary-text">Tap Attend</p>
            </div>
            <span className="rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground" aria-hidden="true">
              Attend
            </span>
          </div>
          <div className="rounded-2xl bg-event-card p-4 shadow-card">
            <p className="text-xs font-semibold text-[#586A66]">At the event</p>
            <p className="text-base font-bold text-primary-text">Scan the host’s code</p>
            <p className="text-[13px] text-muted-foreground">Like you did at {shortTitle}</p>
          </div>
        </Panel>
        {heading('Say you’re going, then check in')}
        <p className="text-base leading-[26px] text-muted-foreground">
          Tap Attend to save an event and invite a friend. When you arrive, scan the host’s QR code. Checking in shows
          who was really there, so the right people can find each other afterwards.
        </p>
        {nextButton}
      </Shell>
    );
  }

  if (step === 'connect') {
    return (
      <Shell>
        {topBar}
        <section className="flex flex-col gap-2 rounded-[20px] bg-event-card p-5">
          <p className="text-base font-bold text-primary-text">After every event</p>
          <p className="text-sm text-[#57514D]">You have 72 hours to tag the people you talked to.</p>
        </section>
        {heading('Tag the people you actually met')}
        <p className="text-base leading-[26px] text-muted-foreground">
          When you both tag each other, you’re connected and can pick up the conversation. Next time you’re at the same
          event, they show up as a familiar face.
        </p>
        {nextButton}
      </Shell>
    );
  }

  if (step === 'interests') {
    const n = interests.length;
    return (
      <Shell>
        {topBar}
        {heading('What are you into?')}
        <p className="-mt-3 text-base text-muted-foreground">Pick 3 to 5. They decide which events fill your feed.</p>
        <div className="flex flex-wrap gap-2.5" role="group" aria-label="Interests">
          {ONBOARDING_INTERESTS.map((i) => {
            const on = interests.includes(i.id);
            return (
              <button
                key={i.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggleInterest(i.id)}
                className={cn(
                  'min-h-11 rounded-full border border-[#586A66] px-4 text-sm',
                  on ? 'bg-[#586A66] font-semibold text-[#FFF5E8]' : 'bg-white font-medium text-[#586A66]',
                )}
              >
                {i.label}
              </button>
            );
          })}
        </div>
        <Footer>
          <p className="text-center text-[13px] text-[#586A66]" aria-live="polite">
            {n >= MIN_INTERESTS ? `${n} selected` : `${n} selected · pick ${MIN_INTERESTS - n} more`}
          </p>
          <button
            type="button"
            onClick={saveInterests}
            disabled={n < MIN_INTERESTS}
            className={cn(primaryCta, 'items-center justify-center rounded-full font-bold')}
          >
            Continue
          </button>
        </Footer>
      </Shell>
    );
  }

  if (step === 'details') {
    const hood = neighbourhoodOptions('Porto');
    return (
      <Shell>
        {topBar}
        {heading(needsAnyDetail ? 'A few details we’re missing' : 'Your profile looks good')}
        <p className="-mt-3 text-sm text-[#586A66]">
          <span className="font-semibold">{[profile.firstName, profile.lastName].filter(Boolean).join(' ')}</span>
          {profile.email ? ` · ${profile.email}` : ''}
        </p>

        <section className="flex items-center gap-4 rounded-[20px] bg-white p-4 shadow-card">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            aria-label={photo ? 'Change profile photo' : 'Add a profile photo'}
            className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-full bg-[#ECE7DC]"
          >
            {photo ? (
              <img src={photo} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
            ) : (
              <Camera className="mx-auto h-6 w-6 text-[#586A66]" aria-hidden="true" />
            )}
          </button>
          <div className="flex min-w-0 flex-col gap-2">
            <p className="text-sm text-muted-foreground">
              {photo ? 'This is how people you meet will recognise you.' : 'Add a photo so people you meet can recognise you.'}
            </p>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="min-h-10 self-start rounded-full border border-primary-text bg-blush px-4 text-sm font-semibold text-primary-text"
            >
              {photo ? 'Change photo' : 'Add photo'}
            </button>
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => handlePhoto(e.target.files?.[0])} />
        </section>

        {needs.nationality && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="welcome-nationality" className="text-[15px] font-semibold text-[#5F716D]">
              Where are you from?
            </Label>
            <TypeaheadSelect
              id="welcome-nationality"
              value={nationality}
              onChange={setNationality}
              placeholder="Type a nationality"
              options={NATIONALITIES.map((item) => ({
                value: item.name,
                label: item.name,
                leading: item.flag,
                sub: item.country,
                searchText: `${item.country} ${item.code}`,
              }))}
              emptyText="No matching nationality"
              pill
            />
          </div>
        )}

        {needs.neighborhood && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="welcome-neighborhood" className="text-[15px] font-semibold text-[#5F716D]">
              Which part of Porto do you live in?
            </Label>
            <TypeaheadSelect
              id="welcome-neighborhood"
              value={neighborhood}
              onChange={(v) => setNeighborhood(v.slice(0, 80))}
              allowFreeText
              showChevron
              placeholder="Type or pick a neighbourhood"
              {...hood}
              emptyText="No matches, your typed neighbourhood will be saved"
              pill
            />
            <p className="text-[13px] text-muted-foreground">Used for nearby events. Others see your neighbourhood, never an address.</p>
          </div>
        )}

        <Footer>
          <button type="button" onClick={saveDetails} className={cn(primaryCta, 'items-center justify-center rounded-full font-bold')}>
            Save and continue
          </button>
          <button type="button" onClick={skipDetails} className={secondaryLink}>
            {detailsOnly ? 'Not now' : 'Skip for now'}
          </button>
        </Footer>
      </Shell>
    );
  }

  // done
  return (
    <Shell>
      {topBar}
      <h1 ref={headingRef} tabIndex={-1} className="font-display text-[32px] font-bold leading-10 text-primary-text outline-none">
        You’re set{firstName ? `, ${firstName}` : ''}
      </h1>
      <p className="text-base leading-[26px] text-muted-foreground">
        {interestNames.length > 0
          ? `Your feed is now picked around ${joinNames(interestNames)}.`
          : 'Your feed is ready.'}
        {hoursLeft > 0 ? ' Before anything else, there’s one thing worth doing.' : ''}
      </p>

      {hoursLeft > 0 && ev && (
        <section className="flex flex-col gap-3 rounded-[20px] bg-event-card p-5 shadow-card">
          <div>
            <h2 className="text-[19px] font-bold leading-[26px] text-primary-text">Who did you meet there?</h2>
            <p className="text-sm text-[#586A66]">{ev.title}</p>
          </div>
          <span className="self-start rounded-full border border-[#586A66] bg-[#ECE7DC] px-2.5 py-1 text-[13px] font-semibold text-[#586A66]">
            {hoursLeft} h left to tag
          </span>
          <p className="text-sm leading-[22px] text-muted-foreground">
            Tag the people you talked to while it’s fresh. If they tag you too, you’re connected.
          </p>
        </section>
      )}

      <Footer>
        {hoursLeft > 0 && ev ? (
          <>
            <button
              type="button"
              onClick={() => finish(`/checkin/${ev.checkinCode}`)}
              className={cn(primaryCta, 'items-center justify-center rounded-full font-bold')}
            >
              Tag people you met
            </button>
            <button type="button" onClick={() => finish('/')} className={secondaryLink}>
              See this week’s events
            </button>
          </>
        ) : (
          <button type="button" onClick={() => finish('/')} className={cn(primaryCta, 'items-center justify-center rounded-full font-bold')}>
            See this week’s events
          </button>
        )}
      </Footer>
    </Shell>
  );
};

const joinNames = (names: string[]) =>
  names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

const Shell = ({ children }: { children: React.ReactNode }) => (
  <main className="min-h-screen bg-background">
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col gap-6 px-6 pb-8 pt-6">{children}</div>
  </main>
);

const Footer = ({ children }: { children: React.ReactNode }) => (
  <div className="mt-auto flex flex-col gap-2 pt-4">{children}</div>
);

const Panel = ({ children }: { children: React.ReactNode }) => (
  <div className="flex flex-col gap-3 rounded-[20px] bg-event-card p-5" aria-hidden="true">
    {children}
  </div>
);

const Pill = ({ children, on }: { children: React.ReactNode; on?: boolean }) => (
  <span
    className={cn(
      'rounded-full px-3 py-1.5 text-[13px] font-semibold',
      on ? 'bg-[#586A66] text-[#FFF5E8]' : 'border border-[#586A66] bg-[#FCFAF3] text-[#586A66]',
    )}
  >
    {children}
  </span>
);

export default WelcomeBack;
