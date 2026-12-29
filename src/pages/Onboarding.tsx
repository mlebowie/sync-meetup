import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Camera } from 'lucide-react';
import syncWordmark from '@/assets/sync-wordmark-ruby.svg';
import ConsentFields from '@/components/ConsentFields';
import OnboardingTour, { TOUR_LENGTH } from '@/components/OnboardingTour';
import GoogleIcon from '@/components/GoogleIcon';
import { TypeaheadSelect } from '@/components/TypeaheadSelect';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { saveAccountProfile, syncProfileWithAccount } from '@/lib/authProfile';
import { pillField, primaryCta, secondaryLink } from '@/lib/ctaStyles';
import { resetFilterTour } from '@/lib/filterTour';
import {
  ABOUT_YOU_PATH,
  MAX_INTERESTS,
  MIN_INTERESTS,
  clearDraftInterests,
  getDraftInterests,
  missingAboutYou,
  needsOnboarding,
  saveDraftInterests,
  setAboutYouReminder,
} from '@/lib/onboarding';
import { CITIES, CITY_NEIGHBORHOODS, NATIONALITIES, cityOfNeighbourhood, neighbourhoodOptions } from '@/lib/onboardingData';
import { prepareProfilePhoto } from '@/lib/profilePhoto';
import { setReturnTo, takeReturnTo } from '@/lib/returnTo';
import {
  INTEREST_GROUPS,
  ONBOARDING_INTERESTS,
  UserProfile,
  calculateAge,
  clearUserProfile,
  getUserProfile,
  saveUserProfile,
} from '@/lib/userProfile';
import { cn } from '@/lib/utils';

const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true';

const maxDob = (() => {
  const date = new Date();
  date.setFullYear(date.getFullYear() - 18);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
})();

type Step = 'interests' | 'account' | 'about' | 'tour';
const STEPS: Step[] = ['interests', 'account', 'about', 'tour'];
const heading = 'font-display text-[22px] leading-7 font-light tracking-[0.015em] text-foreground focus:outline-none sm:text-4xl';

/**
 * Onboarding, the same for everyone: interests, account, about you (can be skipped), a short tour
 * of how SYNC works. The account is created at step two, so nothing is lost if someone leaves after that.
 * New Google members come back here from the home page (OnboardingGate) to add their date of birth and
 * consent. /onboarding?step=about shows only "About you", from the reminder on Home or an email. It also
 * asks for a date of birth and interests when an older account has none; signed out, it goes to log-in first.
 */
const Onboarding = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [params] = useSearchParams();
  const aboutOnly = params.get('step') === 'about';
  const fileRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const [ready, setReady] = useState(DEMO_MODE);
  const [step, setStep] = useState<Step>('interests');
  // The account already exists (signed in with Google): ask only for what Google doesn't share.
  const [viaGoogle, setViaGoogle] = useState(false);
  // The profile as saved so far, once there is an account.
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [tourIndex, setTourIndex] = useState(0);

  const [interests, setInterests] = useState<string[]>(getDraftInterests);
  const [firstName, setFirstName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [dob, setDob] = useState('');
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  // Optional emails. Off unless ticked.
  const [emailOptIn, setEmailOptIn] = useState(false);

  const [photo, setPhoto] = useState<string>();
  const [lastName, setLastName] = useState('');
  const [nationality, setNationality] = useState('');
  const [location, setLocation] = useState('Porto');
  const [neighborhood, setNeighborhood] = useState('');
  // Asked in "About you" only when missing (older accounts). Fixed when the step opens, so a field
  // doesn't vanish as it's filled.
  const [asks, setAsks] = useState({ dob: false, interests: false });

  const interestsById = useMemo(() => new Map(ONBOARDING_INTERESTS.map(i => [i.id, i])), []);

  const startAbout = (p: UserProfile) => {
    setProfile(p);
    setPhoto(p.photo);
    setLastName(p.lastName ?? '');
    setNationality(p.nationality ?? '');
    setLocation(p.location || 'Porto');
    setNeighborhood(p.neighborhood ?? '');
    setDob(p.dateOfBirth ?? '');
    setInterests(p.interests ?? []);
    setAsks({ dob: !p.dateOfBirth, interests: !p.interests?.length });
    setStep('about');
  };

  // Where to start: guests at interests, new Google members where they left off, members go home.
  useEffect(() => {
    if (DEMO_MODE) return;
    let cancelled = false;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user;
      if (user) {
        const current = getUserProfile() ?? (await syncProfileWithAccount(user));
        if (cancelled) return;
        if (needsOnboarding(user, current)) {
          setViaGoogle(true);
          setProfile(current);
          if (getDraftInterests().length >= MIN_INTERESTS) setStep('account');
        } else if (aboutOnly) {
          startAbout(current);
        } else {
          navigate('/', { replace: true });
          return;
        }
      } else if (aboutOnly) {
        // Opened from an email while signed out: log in first, then come back here.
        if (cancelled) return;
        setReturnTo(ABOUT_YOU_PATH);
        navigate('/login', { replace: true });
        return;
      }
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
    // Only on arrival: creating the account during the flow must not send them away.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Each step starts at the top, with focus on its heading for screen readers.
  useEffect(() => {
    if (!moved.current) return;
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  const goTo = (next: Step) => {
    moved.current = true;
    setStep(next);
  };

  const toggleInterest = (id: string) => {
    if (interests.includes(id)) setInterests(interests.filter(value => value !== id));
    else if (interests.length < MAX_INTERESTS) setInterests([...interests, id]);
  };

  const continueFromInterests = () => {
    if (interests.length < MIN_INTERESTS) {
      toast({ title: 'Choose at least three', description: 'Three to five interests help us make useful recommendations.' });
      return;
    }
    saveDraftInterests(interests);
    goTo('account');
  };

  const continueWithGoogle = async () => {
    setBusy(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    if (error) {
      setBusy(false);
      toast({ title: 'Google sign-in failed', description: error.message, variant: 'destructive' });
    }
    // On success the browser goes to Google, then home, then back here to finish.
  };

  const switchAccount = async () => {
    await supabase.auth.signOut({ scope: 'local' });
    clearUserProfile();
    window.dispatchEvent(new Event('sync:profile-changed'));
    setProfile(null);
    setViaGoogle(false);
  };

  const submitAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!dob || (!viaGoogle && (!firstName.trim() || !email.trim() || !password))) {
      toast({ title: 'A few more details', description: 'Fill in every field to continue.' });
      return;
    }
    if (!viaGoogle && password.length < 8) {
      toast({ title: 'Password too short', description: 'Use at least 8 characters.', variant: 'destructive' });
      return;
    }
    if (!(calculateAge(dob) >= 18)) {
      toast({ title: 'You must be at least 18', description: 'SYNC is for adults aged 18 and over.', variant: 'destructive' });
      return;
    }
    if (!privacyAccepted) {
      toast({ title: 'Please accept the privacy policy', description: 'Tick the box to agree to how SYNC handles your data.' });
      return;
    }

    const now = new Date().toISOString();
    // When consent was given, so it can be shown later if asked (GDPR Art. 7(1)).
    const consent = { privacyAcceptedAt: now, ...(emailOptIn ? { emailOptInAt: now } : {}) };
    const consentMeta = { privacy_accepted_at: now, email_opt_in_at: emailOptIn ? now : null };

    setBusy(true);
    try {
      let saved: UserProfile;
      if (viaGoogle) {
        const { data } = await supabase.auth.getSession();
        const user = data.session?.user;
        if (!user || !profile) {
          toast({ title: 'Still signing you in', description: 'Give it a second, then try again.' });
          return;
        }
        saved = { ...profile, dateOfBirth: dob, interests, onboardedAt: now, ...consent };
        // The profile first: saving the consent makes the app reload the profile from the account.
        const { error } = (await saveAccountProfile(user.id, saved))
          ? await supabase.auth.updateUser({ data: consentMeta })
          : { error: new Error('Check your connection and try again.') };
        if (error) {
          toast({ title: "Couldn't save your details", description: error.message, variant: 'destructive' });
          return;
        }
        // Email sign-ups get this from the database when the profile is created; Google's already exists.
        if (emailOptIn) await supabase.from('profiles').update({ email_weekly: true }).eq('id', user.id);
        saveUserProfile(saved, { fromAccount: true });
      } else {
        saved = {
          firstName: firstName.trim().slice(0, 60),
          lastName: '',
          email: email.trim().slice(0, 120),
          dateOfBirth: dob,
          location: 'Porto',
          neighborhood: '',
          nationality: '',
          interests,
          onboardedAt: now,
          ...consent,
        };
        if (!DEMO_MODE) {
          const { data, error } = await supabase.auth.signUp({
            email: saved.email,
            password,
            options: {
              emailRedirectTo: window.location.origin,
              data: { first_name: saved.firstName, ...consentMeta },
            },
          });
          if (error) {
            toast({ title: 'Could not create your account', description: error.message, variant: 'destructive' });
            return;
          }
          if (!data.session) {
            // Only if email confirmation is switched on: the account needs the link in the inbox.
            toast({ title: 'Check your email', description: `We sent a confirmation link to ${saved.email}.` });
          }
        }
        saveUserProfile(saved); // also saves to the account
      }
      setPassword('');
      clearDraftInterests();
      setAboutYouReminder(true); // cleared once the details are in
      moved.current = true;
      startAbout(saved);
    } finally {
      setBusy(false);
    }
  };

  const handlePhoto = async (file?: File) => {
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      toast({ title: 'Photo too large', description: 'Pick an image under 25MB.', variant: 'destructive' });
      return;
    }
    try {
      setPhoto(await prepareProfilePhoto(file));
    } catch {
      toast({ title: "Couldn't read that photo", description: 'Try a JPEG or PNG photo instead.', variant: 'destructive' });
    }
  };

  const goHome = () => {
    if (!aboutOnly) resetFilterTour();
    window.dispatchEvent(new Event('sync:profile-changed'));
    navigate(takeReturnTo() ?? '/', { replace: true });
  };

  const afterAbout = () => (aboutOnly ? goHome() : goTo('tour'));

  const saveAbout = (event: React.FormEvent) => {
    event.preventDefault();
    if (!profile) return;
    // Everything here can be left empty, but what is filled in has to be valid.
    if (asks.dob && dob && !(calculateAge(dob) >= 18)) {
      toast({ title: 'You must be at least 18', description: 'SYNC is for adults aged 18 and over.', variant: 'destructive' });
      return;
    }
    if (asks.interests && interests.length > 0 && interests.length < MIN_INTERESTS) {
      toast({ title: 'Choose at least three', description: 'Three to five interests help us make useful recommendations.' });
      return;
    }
    const next: UserProfile = {
      ...profile,
      ...(asks.dob ? { dateOfBirth: dob } : {}),
      ...(asks.interests ? { interests } : {}),
      photo,
      lastName: lastName.trim().slice(0, 60),
      nationality: nationality.trim().slice(0, 60),
      location: location.trim().slice(0, 80) || 'Porto',
      neighborhood: neighborhood.trim().slice(0, 80),
    };
    try {
      saveUserProfile(next); // also saves to the account
    } catch {
      toast({ title: 'Could not save your profile', description: 'Try a different photo.', variant: 'destructive' });
      return;
    }
    setProfile(next);
    setAboutYouReminder(!!missingAboutYou(next));
    afterAbout();
  };

  const interestPicker = (
    <div className="space-y-6">
      {INTEREST_GROUPS.map(group => (
        <fieldset key={group.label}>
          {/* Same size as the interest pills (15px). */}
          <legend className="mb-2.5 text-[15px] font-semibold uppercase text-muted-foreground">{group.label}</legend>
          <div className="flex flex-wrap gap-2">
            {group.interestIds.map(id => {
              const interest = interestsById.get(id);
              if (!interest) return null;
              const selected = interests.includes(id);
              return (
                // Larger than the app's small tags so they read well next to the 16px buttons;
                // selected fills sage at 80%.
                <Button
                  key={id}
                  type="button"
                  variant="tag"
                  size="tag"
                  className={cn(
                    'h-10 gap-1.5 px-4 text-[15px]',
                    selected && 'bg-[#9EAFAB]/80 text-[#1F110C] hover:bg-[#9EAFAB]/80 hover:text-[#1F110C]',
                  )}
                  onClick={() => toggleInterest(id)}
                  disabled={!selected && interests.length >= MAX_INTERESTS}
                  aria-pressed={selected}
                >
                  <span aria-hidden="true">{interest.icon}</span>{interest.label}
                </Button>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );

  if (!ready) return <main className="min-h-screen bg-background" aria-busy="true" />;

  // The tour's screens share the last quarter of the bar.
  const progress = Math.round(((STEPS.indexOf(step) + (step === 'tour' ? (tourIndex + 1) / TOUR_LENGTH : 1)) / STEPS.length) * 100);

  return (
    <main className="min-h-screen bg-[#FCFAF3] font-sans text-[#57514D]">
      <div className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6 sm:py-10">
        <header className="mb-6 flex justify-center">
          {viaGoogle && step !== 'about' && step !== 'tour' ? (
            // The account isn't finished yet, so home would only bring them back here.
            <img src={syncWordmark} alt="SYNC" className="m-1 h-8 w-auto" />
          ) : (
            <button
              type="button"
              onClick={() => (profile ? goHome() : navigate('/', { replace: true }))}
              aria-label="SYNC, go to the home page"
              className="rounded-md p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <img src={syncWordmark} alt="" className="h-8 w-auto" />
            </button>
          )}
        </header>

        {!(aboutOnly && step === 'about') && (
          <div
            className="mb-10 h-2 overflow-hidden rounded-full bg-[#ECE7DC]"
            role="progressbar"
            aria-label="Onboarding progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none"
              style={{ width: `${progress}%` }}
            />
          </div>
        )}

        {step === 'interests' && (
          <section className="animate-fade-in">
            <div className="mb-7 text-center">
              <h1 ref={headingRef} tabIndex={-1} className={heading}>Choose 3–5 interests</h1>
              <p className="mt-3 text-sm text-muted-foreground">Personalise your home feed with events you actually want to go to.</p>
              <p className="mt-1 text-sm text-muted-foreground">You can change them any time in your profile.</p>
            </div>
            {interestPicker}
            <p className="mt-6 text-center text-sm font-medium text-primary" aria-live="polite">{interests.length} of 5 selected</p>
            <div className="mt-8 flex w-full flex-col items-center">
              <Button type="button" onClick={continueFromInterests} className={primaryCta}>
                Next
              </Button>
            </div>
          </section>
        )}

        {step === 'account' && (
          <section className="mx-auto max-w-md animate-fade-in">
            <div className="mb-7 text-center">
              <h1 ref={headingRef} tabIndex={-1} className={heading}>
                {viaGoogle ? 'Almost there' : 'Create your account'}
              </h1>
              <p className="mt-3 text-sm text-muted-foreground">
                {viaGoogle ? 'Two last details and your account is ready.' : 'Keep your events, chats and connections in one place.'}
              </p>
            </div>

            {!viaGoogle && !DEMO_MODE && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="h-12 w-full rounded-full bg-transparent text-base font-normal"
                  onClick={continueWithGoogle}
                  disabled={busy}
                >
                  <GoogleIcon />
                  <span className="ml-2">Continue with Google</span>
                </Button>
                <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="h-px flex-1 bg-border" />
                  or continue with email
                  <span className="h-px flex-1 bg-border" />
                </div>
              </>
            )}

            <form onSubmit={submitAccount} className="space-y-5" noValidate>
              {!viaGoogle && (
                <>
                  <div>
                    <Label htmlFor="firstName">First name</Label>
                    <Input className={pillField} id="firstName" value={firstName} onChange={e => setFirstName(e.target.value)} maxLength={60} autoComplete="given-name" required />
                  </div>
                  <div>
                    <Label htmlFor="email">Email address</Label>
                    <Input className={pillField} id="email" type="email" value={email} onChange={e => setEmail(e.target.value)} maxLength={120} autoComplete="email" required />
                  </div>
                  <div>
                    <Label htmlFor="password">Password</Label>
                    <Input className={pillField} id="password" type="password" value={password} onChange={e => setPassword(e.target.value)} minLength={8} autoComplete="new-password" aria-describedby="password-hint" required />
                    <p id="password-hint" className="mt-1 text-xs text-muted-foreground">At least 8 characters.</p>
                  </div>
                </>
              )}
              <div>
                <Label htmlFor="dob">Date of birth</Label>
                <Input className={pillField} id="dob" type="date" value={dob} onChange={e => setDob(e.target.value)} max={maxDob} autoComplete="bday" aria-describedby="dob-hint" required />
                <p id="dob-hint" className="mt-1 text-xs text-muted-foreground">You must be 18 or older. Other members don't see this.</p>
              </div>

              {/* Required privacy consent and the optional email opt-in, both unticked by default. */}
              <ConsentFields
                idPrefix="onboarding"
                privacyAccepted={privacyAccepted}
                onPrivacyAccepted={setPrivacyAccepted}
                emailOptIn={emailOptIn}
                onEmailOptIn={setEmailOptIn}
              />

              <div className="flex w-full flex-col items-center pt-3">
                <Button type="submit" className={primaryCta} disabled={busy}>
                  {viaGoogle ? 'Next' : 'Create account'}
                </Button>
                <button type="button" onClick={() => goTo('interests')} className={secondaryLink}>
                  Back
                </button>
              </div>
            </form>

            <p className="mt-4 text-center text-sm text-muted-foreground">
              {viaGoogle ? (
                <>
                  Signed in as {profile?.email}.{' '}
                  <button type="button" onClick={switchAccount} className="font-medium text-primary hover:underline">
                    Use a different account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <Link to="/login" className="font-medium text-primary hover:underline">Log in</Link>
                </>
              )}
            </p>
          </section>
        )}

        {step === 'about' && (
          <section className="mx-auto max-w-md animate-fade-in">
            <div className="mb-7 text-center">
              <h1 ref={headingRef} tabIndex={-1} className={heading}>About you</h1>
              <p className="mt-3 text-sm text-muted-foreground">Help the people you meet recognise you.</p>
            </div>

            <form onSubmit={saveAbout} className="space-y-5">
              <div className="flex flex-col items-center text-center">
                <Button type="button" variant="outline" size="icon" onClick={() => fileRef.current?.click()} className="h-24 w-24 shrink-0 overflow-hidden rounded-full border-dashed p-0" aria-label={photo ? 'Change profile photo' : 'Upload profile photo'}>
                  {photo ? <img src={photo} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" /> : <Camera className="h-6 w-6 text-muted-foreground" />}
                </Button>
                <button type="button" className={secondaryLink} onClick={() => fileRef.current?.click()}>{photo ? 'Change photo' : 'Upload photo'}</button>
                <p className="text-sm text-muted-foreground">A clear photo of you. No avatars.</p>
                <input ref={fileRef} type="file" accept="image/*" className="hidden" aria-label="Profile photo file" onChange={e => handlePhoto(e.target.files?.[0])} />
              </div>

              <div>
                <Label htmlFor="lastName">Last name</Label>
                <Input className={pillField} id="lastName" value={lastName} onChange={e => setLastName(e.target.value)} maxLength={60} autoComplete="family-name" />
              </div>
              <div>
                <Label htmlFor="nationality">Nationality</Label>
                <TypeaheadSelect pill id="nationality" value={nationality} onChange={setNationality} placeholder="Type a nationality" options={NATIONALITIES.map(item => ({ value: item.name, label: item.name, leading: item.flag, sub: item.country, searchText: `${item.country} ${item.code}` }))} emptyText="No matching nationality" />
              </div>
              <div>
                <Label htmlFor="location">City</Label>
                <TypeaheadSelect pill id="location" value={location} onChange={value => { setLocation(value); setNeighborhood(''); }} showChevron placeholder="Select a city" options={CITIES.map(city => ({ value: city, label: city }))} emptyText="No matching cities" />
              </div>
              <div>
                <Label htmlFor="neighborhood">Neighbourhood</Label>
                {CITY_NEIGHBORHOODS[location] ? <TypeaheadSelect pill id="neighborhood" value={neighborhood} onChange={value => { setNeighborhood(value); const city = cityOfNeighbourhood(value); if (city && city !== location) setLocation(city); }} placeholder="Select a neighbourhood" {...neighbourhoodOptions(location)} emptyText="No matching neighbourhoods" /> : <Input className={pillField} id="neighborhood" value={neighborhood} onChange={event => setNeighborhood(event.target.value)} disabled={!location} />}
              </div>
              {asks.dob && (
                <div>
                  <Label htmlFor="about-dob">Date of birth</Label>
                  <Input className={pillField} id="about-dob" type="date" value={dob} onChange={e => setDob(e.target.value)} max={maxDob} autoComplete="bday" aria-describedby="about-dob-hint" />
                  <p id="about-dob-hint" className="mt-1 text-xs text-muted-foreground">You must be 18 or older. Other members don't see this.</p>
                </div>
              )}
              {asks.interests && (
                <div role="group" aria-labelledby="about-interests" className="pt-2">
                  <p id="about-interests" className="mb-4 text-sm font-medium text-foreground">Choose 3–5 interests</p>
                  {interestPicker}
                  <p className="mt-4 text-sm font-medium text-primary" aria-live="polite">{interests.length} of 5 selected</p>
                </div>
              )}

              <div className="flex w-full flex-col items-center pt-3">
                <Button type="submit" className={primaryCta}>{aboutOnly ? 'Save' : 'Next'}</Button>
                <button type="button" onClick={afterAbout} className={secondaryLink}>{aboutOnly ? 'Not now' : 'Skip for now'}</button>
              </div>
            </form>
          </section>
        )}

        {/* How SYNC works, from ticket to chat: last, so it's fresh when they open their feed. */}
        {step === 'tour' && <OnboardingTour index={tourIndex} onIndex={setTourIndex} onDone={goHome} />}
      </div>
    </main>
  );
};

export default Onboarding;
