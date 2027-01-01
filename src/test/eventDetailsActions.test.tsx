import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import EventDetailsModal from '@/components/EventDetailsModal';
import { Event } from '@/types/event';

vi.mock('@/context/WishlistContext', () => ({ useWishlist: () => ({ isWishlisted: () => false, toggle: vi.fn() }) }));
vi.mock('@/context/EventRatingContext', () => ({
  useEventRatings: () => ({ friendScore: () => null, ratingCount: () => 0, ratings: [] }),
}));
vi.mock('@/components/EventPhotoCarousel', () => ({ default: ({ children }: { children?: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/OrganizerDetailsDialog', () => ({ default: () => null }));

const event = {
  id: 'e1',
  title: 'Yin yoga',
  description: 'Slow.',
  date: new Date(Date.now() + 86400000),
  time: '19:00',
  location: 'Rua do Duque de Saldanha 186, Porto',
  vibe: 'chill',
  participants: [],
  organizer: { id: 'o1', name: 'Cozy Yoga', type: 'company', rating: 0, reviewCount: 0, eventsHosted: 0, location: 'Porto, Portugal', avatar: 'https://x/cozy.png' },
} as unknown as Event;

const show = (props: Partial<React.ComponentProps<typeof EventDetailsModal>> = {}) =>
  render(<EventDetailsModal event={event} open onOpenChange={vi.fn()} isAttending={false} onAttend={vi.fn()} {...props} />);

describe('event details', () => {
  it("shows the host's picture when there is one", () => {
    show();
    expect(document.querySelector('img[src="https://x/cozy.png"]')).toBeTruthy();
  });

  it('opens the group chat only for people going', () => {
    const onOpenGroupChat = vi.fn();
    const { rerender } = show({ onOpenGroupChat });
    fireEvent.click(screen.getByRole('button', { name: 'Join group chat' }));
    expect(onOpenGroupChat).not.toHaveBeenCalled();
    rerender(<EventDetailsModal event={event} open onOpenChange={vi.fn()} isAttending onAttend={vi.fn()} onOpenGroupChat={onOpenGroupChat} />);
    fireEvent.click(screen.getByRole('button', { name: 'Join group chat' }));
    expect(onOpenGroupChat).toHaveBeenCalledWith(event);
  });

  it('invites a friend, but not from the guest view', () => {
    const onInvite = vi.fn();
    const { unmount } = show({ onInvite });
    fireEvent.click(screen.getByRole('button', { name: 'Invite a friend' }));
    expect(onInvite).toHaveBeenCalledOnce();
    unmount();
    show({ onInvite, guest: true });
    expect(screen.queryByRole('button', { name: 'Invite a friend' })).toBeNull();
  });

  it('offers Share to story to everyone', () => {
    const { unmount } = show({ onInvite: vi.fn() });
    expect(screen.getByRole('button', { name: 'Share to story' })).toBeTruthy();
    unmount();
    show({ guest: true });
    expect(screen.getByRole('button', { name: 'Share to story' })).toBeTruthy();
  });
});
