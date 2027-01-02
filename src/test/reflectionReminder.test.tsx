import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import NotificationsPopover from '@/components/NotificationsPopover';
import { clearTestModeStorage } from '@/lib/clearTestModeStorage';

const ID = '11111111-1111-1111-1111-111111111111';
const hour = 3_600_000;
const event = { id: ID, title: 'Yin Yoga', participants: [], date: new Date(Date.now() - 5 * hour) };
let rated = false;
let signals: { taggedId: string; eventId: string }[] = [];

// jsdom has no layout, so the real popover's positioning takes seconds here; a plain one behaves the same.
vi.mock('@/components/ui/popover', async () => {
  const { createContext, useContext } = await import('react');
  type State = { open: boolean; onOpenChange: (open: boolean) => void };
  const Ctx = createContext<State>({ open: false, onOpenChange: () => undefined });
  return {
    Popover: ({ children, ...state }: State & { children: React.ReactNode }) => <Ctx.Provider value={state}>{children}</Ctx.Provider>,
    PopoverTrigger: ({ children }: { children: React.ReactNode }) => {
      const { onOpenChange } = useContext(Ctx);
      return <div onClick={() => onOpenChange(true)}>{children}</div>;
    },
    PopoverContent: ({ children }: { children: React.ReactNode }) => (useContext(Ctx).open ? <div>{children}</div> : null),
  };
});
vi.mock('@/context/ActivityHistoryContext', () => ({
  useActivityHistory: () => ({ tagAttendee: vi.fn(), hasTaggedMe: () => false, tags: [], connectionIds: new Set() }),
}));
vi.mock('@/context/EventRatingContext', () => ({
  useEventRatings: () => ({ rateEvent: vi.fn(), myRating: () => (rated ? { value: 'definitely' } : undefined) }),
}));
vi.mock('@/context/EventMediaContext', () => ({ useEventMedia: () => ({ addPhoto: vi.fn() }) }));
vi.mock('@/context/EventsContext', () => ({ useEvents: () => ({ allEvents: [] }) }));
vi.mock('@/context/AttendingContext', () => ({ useAttending: () => ({ attending: new Set(), setAttending: vi.fn() }) }));
vi.mock('@/context/SocialContext', () => ({ useSocial: () => ({ dms: {}, currentUser: { id: 'me' } }) }));
vi.mock('@/lib/connectionsDb', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/connectionsDb')>()),
  useConnectionsDb: () => ({
    userId: 'me', attendance: new Map([[ID, { confirmed: false }]]), connections: new Map(), people: new Map(), signals,
    events: new Map([[ID, event]]),
    toTag: [{ eventId: ID, confirmed: false, endedAt: new Date(Date.now() - 3 * hour), closesAt: new Date(Date.now() + 69 * hour) }],
  }),
  confirmAttendanceDb: vi.fn(async () => null),
  loadTaggablePeople: vi.fn(async () => [{ id: 'real', name: 'Real Attendee', avatar: '' }]),
}));

// Closes when a notification is opened, as in the header.
const Bell = () => {
  const [open, setOpen] = useState(true);
  return <NotificationsPopover open={open} onOpenChange={setOpen} />;
};
const bell = () => render(<MemoryRouter><Bell /></MemoryRouter>);

describe('after an event ends', () => {
  beforeEach(() => { rated = false; signals = []; });

  it('asks to rate and review, shows real attendees after Skip, and keeps asking', async () => {
    bell();
    fireEvent.click(screen.getByText('How was Yin Yoga?'));
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    expect(await screen.findByText('Real Attendee')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByText('Real Attendee')).toBeNull());
    // Skipped, so the full rating can still be done from the same notification.
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    fireEvent.click(await screen.findByText('How was Yin Yoga?'));
    expect(await screen.findByText('Would you bring a friend to Yin Yoga next time?')).toBeInTheDocument();
  });

  it('asks only about tagging once rated, and nothing once both are done', () => {
    rated = true;
    const { unmount } = bell();
    expect(screen.queryByText('How was Yin Yoga?')).toBeNull();
    expect(screen.getByText('Who did you click with at Yin Yoga?')).toBeInTheDocument();
    unmount();
    signals = [{ taggedId: 'real', eventId: ID }];
    bell();
    expect(screen.queryByText(/Yin Yoga/)).toBeNull();
  });
});

describe('retired test mode', () => {
  it('clears only its own storage', () => {
    localStorage.setItem('sync.sampleChats.v1.me', '{}');
    localStorage.setItem('sync.testMode.last.v1', 'x');
    localStorage.setItem('sync.eventPhotos.v1', '[]');
    clearTestModeStorage();
    expect(localStorage.getItem('sync.sampleChats.v1.me')).toBeNull();
    expect(localStorage.getItem('sync.testMode.last.v1')).toBeNull();
    expect(localStorage.getItem('sync.eventPhotos.v1')).toBe('[]');
  });
});
