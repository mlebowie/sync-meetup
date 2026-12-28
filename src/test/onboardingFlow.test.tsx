import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const auth = vi.hoisted(() => ({
  user: null as null | { id: string; email: string; user_metadata: Record<string, unknown> },
  signUp: vi.fn(),
  updateUser: vi.fn(),
  signInWithOAuth: vi.fn(),
}));
const save = vi.hoisted(() => vi.fn());
const weekly = vi.hoisted(() => vi.fn());

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: auth.user ? { user: auth.user } : null } }),
      signUp: auth.signUp,
      updateUser: auth.updateUser,
      signInWithOAuth: auth.signInWithOAuth,
      signOut: async () => ({ error: null }),
    },
    from: () => ({ update: (row: unknown) => ({ eq: async () => { weekly(row); return { error: null }; } }) }),
  },
}));
vi.mock('@/lib/authProfile', () => ({ saveAccountProfile: save, syncProfileWithAccount: vi.fn() }));

import Onboarding from '@/pages/Onboarding';
import OnboardingGate from '@/components/OnboardingGate';
import AboutYouBanner from '@/components/AboutYouBanner';
import { getDraftInterests, hasAboutYouReminder, missingAboutYou, needsOnboarding, saveDraftInterests, setAboutYouReminder } from '@/lib/onboarding';
import { takeReturnTo } from '@/lib/returnTo';
import { UserProfile, getUserProfile, saveUserProfile } from '@/lib/userProfile';

// jsdom has no ResizeObserver; the checkboxes use it.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

const show = (path = '/onboarding') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <OnboardingGate />
      <Routes>
        <Route path="/" element={<p>Home page</p>} />
        <Route path="/onboarding" element={<Onboarding />} />
        <Route path="/login" element={<p>Log-in page</p>} />
      </Routes>
    </MemoryRouter>,
  );

const starter = (extra: Partial<UserProfile> = {}): UserProfile => ({
  firstName: 'Ana', lastName: 'Silva', email: 'ana@sync.test', dateOfBirth: '', location: 'Porto',
  neighborhood: '', nationality: '', interests: [], ...extra,
});
const pick = (...names: RegExp[]) => names.forEach(n => fireEvent.click(screen.getByRole('button', { name: n })));
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  auth.user = null;
  window.scrollTo = vi.fn();
  [save, weekly, auth.signUp, auth.updateUser, auth.signInWithOAuth].forEach(f => f.mockReset());
  save.mockResolvedValue(true);
  auth.signUp.mockResolvedValue({ data: { session: {} }, error: null });
  auth.updateUser.mockResolvedValue({ error: null });
  auth.signInWithOAuth.mockResolvedValue({ error: null });
});

describe('onboarding with email', () => {
  const toAccount = async () => {
    show();
    await screen.findByRole('heading', { name: 'Choose 3–5 interests' });
    pick(/Sports/, /Dance/, /Games/);
    click('Next');
  };

  it('goes interests, account, about you (skipped), tour, home', async () => {
    await toAccount();
    type('First name', 'Ana');
    type('Email address', 'ana@sync.test');
    type('Password', 'long-enough');
    type('Date of birth', '1995-05-05');
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    click('Create account');
    await screen.findByRole('heading', { name: 'About you' });
    expect(auth.signUp).toHaveBeenCalledTimes(1);
    expect(auth.signUp.mock.calls[0][0].options.data.privacy_accepted_at).toBeTruthy();
    expect(getUserProfile()?.interests).toHaveLength(3);
    click('Skip for now');
    expect(hasAboutYouReminder()).toBe(true);
    click('Get tickets');
    click("I'm going");
    click('Next');
    click('Definitely');
    click('Next');
    click('Lena');
    click('Diego'); // a fourth is ignored
    click('Tag 3 people');
    expect(screen.getByText('Marta tagged you too, so your chat is open.')).toBeTruthy();
    click('Find your first event');
    expect(await screen.findByText('Home page')).toBeTruthy();
  });

  it('refuses under-18s and missing consent', async () => {
    await toAccount();
    type('First name', 'Ana');
    type('Email address', 'ana@sync.test');
    type('Password', 'long-enough');
    type('Date of birth', `${new Date().getFullYear() - 10}-01-01`);
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    click('Create account');
    type('Date of birth', '1995-05-05');
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    click('Create account');
    expect(auth.signUp).not.toHaveBeenCalled();
  });
});

describe('onboarding with Google', () => {
  beforeEach(() => {
    auth.user = { id: 'u1', email: 'ana@sync.test', user_metadata: {} };
    saveUserProfile(starter(), { fromAccount: true });
  });

  it('brings a new member from home to finish, keeping the interests they picked', async () => {
    saveDraftInterests(['sports', 'dance', 'games']);
    show('/');
    await screen.findByRole('heading', { name: 'Almost there' });
    expect(screen.queryByLabelText('Password')).toBeNull();
    type('Date of birth', '1995-05-05');
    screen.getAllByRole('checkbox').forEach(c => fireEvent.click(c));
    click('Next');
    await screen.findByRole('heading', { name: 'About you' });
    expect(save.mock.calls[0][1]).toMatchObject({ dateOfBirth: '1995-05-05', interests: ['sports', 'dance', 'games'] });
    expect(auth.updateUser.mock.calls[0][0].data.privacy_accepted_at).toBeTruthy();
    expect(weekly).toHaveBeenCalledWith({ email_weekly: true });
  });

  it('asks for interests first when they came from the log-in page', async () => {
    show('/');
    expect(await screen.findByRole('heading', { name: 'Choose 3–5 interests' })).toBeTruthy();
  });

  it('stays on the step when the account could not be saved', async () => {
    saveDraftInterests(['sports', 'dance', 'games']);
    save.mockResolvedValue(false);
    show();
    await screen.findByRole('heading', { name: 'Almost there' });
    type('Date of birth', '1995-05-05');
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    click('Next');
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(auth.updateUser).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Almost there' })).toBeTruthy();
  });

  it('leaves members who already have interests alone', async () => {
    saveUserProfile(starter({ interests: ['sports', 'dance', 'games'] }), { fromAccount: true });
    show('/onboarding');
    expect(await screen.findByText('Home page')).toBeTruthy();
  });
});

describe('about you reminder', () => {
  it('names what is missing, opens only that step, and ends when it is complete', async () => {
    auth.user = { id: 'u1', email: 'ana@sync.test', user_metadata: { privacy_accepted_at: 'x' } };
    saveUserProfile(starter({ interests: ['sports', 'dance', 'games'], photo: 'data:x', neighborhood: 'Bonfim', nationality: 'Portuguese', dateOfBirth: '1995-05-05' }), { fromAccount: true });
    setAboutYouReminder(true);
    show('/onboarding?step=about');
    await screen.findByRole('heading', { name: 'About you' });
    click('Save');
    expect(await screen.findByText('Home page')).toBeTruthy();
    expect(hasAboutYouReminder()).toBe(false);
  });

  it('waits for the feed banner, and Dismiss ends it', () => {
    saveUserProfile(starter({ photo: 'data:x', dateOfBirth: '1995-05-05', interests: ['sports', 'dance', 'games'] }), { fromAccount: true });
    const first = render(<MemoryRouter><AboutYouBanner feedBannerPossible /></MemoryRouter>);
    expect(screen.queryByText('Finish your profile')).toBeNull();
    first.unmount();
    render(<MemoryRouter><AboutYouBanner feedBannerPossible={false} /></MemoryRouter>);
    expect(screen.getByText(/Add your nationality and neighbourhood, so/)).toBeTruthy();
    click('Dismiss');
    expect(hasAboutYouReminder()).toBe(false);
  });
});

describe('about you for older accounts', () => {
  const member = (extra: Partial<UserProfile> = {}) => {
    auth.user = { id: 'u1', email: 'ana@sync.test', user_metadata: { privacy_accepted_at: 'x' } };
    saveUserProfile(starter({ photo: 'data:x', neighborhood: 'Bonfim', nationality: 'Portuguese', ...extra }), { fromAccount: true });
  };

  it('asks for a missing date of birth and interests, and saves both', async () => {
    member();
    show('/onboarding?step=about');
    await screen.findByRole('heading', { name: 'About you' });
    type('Date of birth', '1995-05-05');
    pick(/Sports/, /Dance/, /Games/);
    click('Save');
    expect(await screen.findByText('Home page')).toBeTruthy();
    expect(getUserProfile()).toMatchObject({ dateOfBirth: '1995-05-05', neighborhood: 'Bonfim', photo: 'data:x' });
    expect(getUserProfile()?.interests).toHaveLength(3);
  });

  it('refuses an under-18 date of birth or fewer than three interests, but both can be left empty', async () => {
    member();
    show('/onboarding?step=about');
    await screen.findByRole('heading', { name: 'About you' });
    type('Date of birth', `${new Date().getFullYear() - 10}-01-01`);
    click('Save');
    type('Date of birth', '');
    pick(/Sports/);
    click('Save');
    expect(screen.getByRole('heading', { name: 'About you' })).toBeTruthy();
    expect(getUserProfile()).toMatchObject({ dateOfBirth: '', interests: [] });
    pick(/Sports/);
    click('Save');
    expect(await screen.findByText('Home page')).toBeTruthy();
  });

  it('does not ask again for what is already there', async () => {
    member({ dateOfBirth: '1995-05-05', interests: ['sports', 'dance', 'games'] });
    show('/onboarding?step=about');
    await screen.findByRole('heading', { name: 'About you' });
    expect(screen.queryByLabelText('Date of birth')).toBeNull();
    expect(screen.queryByText('Choose 3–5 interests')).toBeNull();
  });

  it('signed out, goes to log-in and remembers to come back', async () => {
    show('/onboarding?step=about');
    expect(await screen.findByText('Log-in page')).toBeTruthy();
    expect(takeReturnTo()).toBe('/onboarding?step=about');
  });
});

describe('onboarding rules', () => {
  it('needsOnboarding only without consent and interests', () => {
    expect(needsOnboarding({ user_metadata: {} }, { interests: [] })).toBe(true);
    expect(needsOnboarding({ user_metadata: { privacy_accepted_at: 'x' } }, { interests: [] })).toBe(false);
    expect(needsOnboarding({ user_metadata: {} }, { interests: ['sports'] })).toBe(false);
    expect(needsOnboarding(null, { interests: [] })).toBe(false);
  });
  it('forgets picked interests after an hour', () => {
    saveDraftInterests(['sports'], 0);
    expect(getDraftInterests(59 * 60_000)).toEqual(['sports']);
    expect(getDraftInterests(61 * 60_000)).toEqual([]);
  });
  it('lists missing details in words', () => {
    const rest = { dateOfBirth: '1995-05-05', interests: ['sports'] };
    expect(missingAboutYou({ nationality: '', neighborhood: '', ...rest })).toBe('photo, nationality and neighbourhood');
    expect(missingAboutYou({ photo: 'x', nationality: 'Dutch', neighborhood: 'Foz', ...rest })).toBe('');
    expect(missingAboutYou({ photo: 'x', nationality: 'Dutch', neighborhood: '', dateOfBirth: '', interests: [] })).toBe(
      'neighbourhood, date of birth and interests',
    );
  });
});
