import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PostEventReflectionDialog from '@/components/PostEventReflectionDialog';
import { Event } from '@/types/event';

const confirmAttendanceDb = vi.fn(async (_id: string) => null);
const rateEvent = vi.fn();

vi.mock('@/context/ActivityHistoryContext', () => ({
  useActivityHistory: () => ({ tagAttendee: vi.fn(), hasTaggedMe: () => false, testOn: true }),
}));
vi.mock('@/context/EventRatingContext', () => ({
  useEventRatings: () => ({ rateEvent, myRating: () => ({ value: 'definitely', comment: 'Lovely class' }) }),
}));
vi.mock('@/context/EventMediaContext', () => ({ useEventMedia: () => ({ addPhoto: vi.fn() }) }));
vi.mock('@/data/mockData', () => ({ mockParticipants: [{ id: '1', name: 'Sample Person', avatar: '' }] }));
vi.mock('@/lib/connectionsDb', () => ({
  useConnectionsDb: () => ({ userId: 'me', attendance: new Map() }),
  isDbId: () => true,
  confirmAttendanceDb: (id: string) => confirmAttendanceDb(id),
  declineAttendanceDb: vi.fn(),
  loadTaggablePeople: vi.fn(async () => [{ id: 'real', name: 'Real Attendee', avatar: '' }]),
  sendTagsDb: vi.fn(),
  dismissTagReminder: vi.fn(),
}));

const open = (date: Date) => {
  const event = { id: '11111111-1111-1111-1111-111111111111', title: 'Yin Yoga', participants: [], date } as unknown as Event;
  render(<MemoryRouter><PostEventReflectionDialog event={event} open onOpenChange={vi.fn()} /></MemoryRouter>);
};

describe('post-event reflection in admin test mode', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows the real attendees of an event that happened', async () => {
    open(new Date(Date.now() - 86_400_000));
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(await screen.findByText('Real Attendee')).toBeInTheDocument();
    expect(screen.queryByText('Sample Person')).toBeNull();
    expect(confirmAttendanceDb).toHaveBeenCalledTimes(1);
  });

  it('keeps sample people, and saves no attendance, for an upcoming event', async () => {
    open(new Date(Date.now() + 86_400_000));
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(await screen.findByText('Sample Person')).toBeInTheDocument();
    expect(confirmAttendanceDb).not.toHaveBeenCalled();
  });

  it('starts from the review already saved', () => {
    open(new Date(Date.now() - 86_400_000));
    expect(screen.getByLabelText('Your review')).toHaveValue('Lovely class');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(rateEvent).toHaveBeenCalledWith(expect.any(String), 'definitely', 'Lovely class');
  });
});
