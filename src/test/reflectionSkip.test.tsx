import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PostEventReflectionDialog from '@/components/PostEventReflectionDialog';
import { Event } from '@/types/event';

vi.mock('@/context/ActivityHistoryContext', () => ({
  useActivityHistory: () => ({ tagAttendee: vi.fn(), hasTaggedMe: () => false, testOn: false }),
}));
vi.mock('@/context/EventRatingContext', () => ({ useEventRatings: () => ({ rateEvent: vi.fn(), myRating: () => undefined }) }));
vi.mock('@/context/EventMediaContext', () => ({ useEventMedia: () => ({ addPhoto: vi.fn() }) }));
vi.mock('@/lib/connectionsDb', () => ({
  useConnectionsDb: () => ({ userId: null }),
  isDbId: () => false,
  confirmAttendanceDb: vi.fn(),
  loadTaggablePeople: vi.fn(),
  sendTagsDb: vi.fn(),
  dismissTagReminder: vi.fn(),
}));

const event = { id: 'e1', title: 'MAD Christmas Market', participants: [] } as unknown as Event;

describe('post-event reflection: Skip on the first question', () => {
  it('moves on to tagging instead of closing', () => {
    const onOpenChange = vi.fn();
    render(
      <MemoryRouter>
        <PostEventReflectionDialog event={event} open onOpenChange={onOpenChange} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(screen.getByText('Tag up to 3 people')).toBeInTheDocument();
  });
});
