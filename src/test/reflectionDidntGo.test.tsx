import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PostEventReflectionDialog from '@/components/PostEventReflectionDialog';
import { Event } from '@/types/event';

const declineAttendanceDb = vi.fn(async (_id: string) => null);
const confirmAttendanceDb = vi.fn(async (_id: string) => null);
let confirmed = false;

vi.mock('@/context/ActivityHistoryContext', () => ({
  useActivityHistory: () => ({ tagAttendee: vi.fn(), hasTaggedMe: () => false, testOn: false }),
}));
vi.mock('@/context/EventRatingContext', () => ({ useEventRatings: () => ({ rateEvent: vi.fn(), myRating: () => undefined }) }));
vi.mock('@/context/EventMediaContext', () => ({ useEventMedia: () => ({ addPhoto: vi.fn() }) }));
vi.mock('@/lib/connectionsDb', () => ({
  useConnectionsDb: () => ({ userId: 'me', attendance: new Map([['11111111-1111-1111-1111-111111111111', { confirmed }]]) }),
  isDbId: () => true,
  confirmAttendanceDb: (id: string) => confirmAttendanceDb(id),
  declineAttendanceDb: (id: string) => declineAttendanceDb(id),
  loadTaggablePeople: vi.fn(async () => []),
  sendTagsDb: vi.fn(),
  dismissTagReminder: vi.fn(),
}));

const event = { id: '11111111-1111-1111-1111-111111111111', title: 'Sunset Run', participants: [] } as unknown as Event;
const open = (onOpenChange = vi.fn()) => {
  render(<MemoryRouter><PostEventReflectionDialog event={event} open onOpenChange={onOpenChange} /></MemoryRouter>);
  return onOpenChange;
};

describe("post-event reflection: I didn't go", () => {
  it('saves that they did not go, without confirming, and closes', async () => {
    confirmed = false;
    const onOpenChange = open();
    fireEvent.click(screen.getByRole('button', { name: "I didn't go" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(declineAttendanceDb).toHaveBeenCalledWith(event.id);
    expect(confirmAttendanceDb).not.toHaveBeenCalled();
  });
  it('is not offered once they checked in', () => {
    confirmed = true;
    open();
    expect(screen.queryByRole('button', { name: "I didn't go" })).not.toBeInTheDocument();
  });
});
