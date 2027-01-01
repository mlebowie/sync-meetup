import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PostEventReflectionDialog from '@/components/PostEventReflectionDialog';
import { Event } from '@/types/event';

// Who tagged you back, set per test.
let mutualIds = new Set<string>();
const toast = vi.fn();
const finishReviewDb = vi.fn(async (_id: string) => {});

vi.mock('@/context/ActivityHistoryContext', () => ({
  useActivityHistory: () => ({ tagAttendee: vi.fn(), hasTaggedMe: (id: string) => mutualIds.has(id) }),
}));
vi.mock('@/context/EventRatingContext', () => ({ useEventRatings: () => ({ rateEvent: vi.fn(), myRating: () => undefined }) }));
vi.mock('@/context/EventMediaContext', () => ({ useEventMedia: () => ({ addPhoto: vi.fn() }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/lib/userProfile', () => ({ getUserProfile: () => null }));
vi.mock('@/data/mockData', () => ({ mockParticipants: [] }));
vi.mock('@/lib/connectionsDb', () => ({
  confirmAttendanceDb: vi.fn(),
  dismissTagReminder: vi.fn(),
  finishReviewDb: (id: string) => finishReviewDb(id),
  isDbId: () => false,
  loadTaggablePeople: vi.fn(),
  sendTagsDb: vi.fn(),
  useConnectionsDb: () => ({ userId: null }),
}));

const event = {
  id: 'e1',
  title: 'Board games night',
  date: new Date(Date.now() - 86400000),
  participants: [
    { id: 'p1', name: 'Ana Silva', avatar: 'a.jpg' },
    { id: 'p2', name: 'Rui Costa', avatar: 'b.jpg' },
  ],
} as unknown as Event;

const onOpenChange = vi.fn();
const onOpenDM = vi.fn();

/** Rate, tag the given people, skip the photo: lands on the matches screen when someone tagged back. */
const reachMatches = (names: string[]) => {
  render(
    <MemoryRouter>
      <PostEventReflectionDialog event={event} open onOpenChange={onOpenChange} onOpenDM={onOpenDM} />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Definitely' }));
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  names.forEach(n => fireEvent.click(screen.getByRole('button', { name: n })));
  fireEvent.click(screen.getByRole('button', { name: /^Tag / }));
  fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
};

describe('closing the matches screen', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mutualIds = new Set();
  });

  it('asks you to say hello before closing, and offers to message the one match', () => {
    mutualIds = new Set(['p1']);
    reachMatches(['Ana Silva']);
    expect(screen.getByText('You tagged each other')).toBeInTheDocument();
    expect(finishReviewDb).toHaveBeenCalledWith('e1');

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(screen.getByText('Say hello before you go?')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Message Ana/ }));
    expect(onOpenDM).toHaveBeenCalledWith('p1', 'Board games night');
  });

  it('Done asks too; with several matches you go back to choose, and Later closes with a reminder', () => {
    mutualIds = new Set(['p1', 'p2']);
    reachMatches(['Ana Silva', 'Rui Costa']);

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByText(/2 people tagged you back/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Choose who to message' }));
    expect(screen.getByText('You tagged each other')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Later' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Your new connections are waiting' }));
  });

  it('skipping the photo finishes with a confirmation when nobody tagged you back', () => {
    reachMatches(['Ana Silva']);
    expect(screen.getByText("You're all set")).toBeInTheDocument();
    expect(finishReviewDb).toHaveBeenCalledWith('e1');
    expect(onOpenChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByText('Say hello before you go?')).not.toBeInTheDocument();
  });
});
