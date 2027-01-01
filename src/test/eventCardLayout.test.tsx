import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import EventCard from '@/components/EventCard';
import { Event } from '@/types/event';

vi.mock('@/context/AttendingContext', () => ({ useAttending: () => ({ isAttending: () => false, toggle: vi.fn() }) }));
vi.mock('@/context/SocialContext', () => ({ useSocial: () => ({ ensureGroupChat: vi.fn() }) }));
vi.mock('@/context/InvitesContext', () => ({ useInvites: () => ({ getInvited: () => [] }) }));
vi.mock('@/context/ActivityHistoryContext', () => ({ useActivityHistory: () => ({ crossedPathsWith: () => [] }) }));
vi.mock('@/context/EventsContext', () => ({ useEvents: () => ({ events: [] }) }));
vi.mock('@/context/WishlistContext', () => ({ useWishlist: () => ({ isWishlisted: () => false, toggle: vi.fn() }) }));
// Dialogs and sheets stay closed in these tests.
vi.mock('@/components/EventDetailsModal', () => ({ default: () => null }));
vi.mock('@/components/AttendConfirmationDialog', () => ({ default: () => null }));
vi.mock('@/components/InviteFriendsDialog', () => ({ default: () => null }));
vi.mock('@/components/InvitedSummary', () => ({ default: () => null }));
vi.mock('@/components/WaitlistDialog', () => ({ default: () => null }));
vi.mock('@/components/TicketSheet', () => ({ default: () => null }));
vi.mock('@/components/SignupSheet', () => ({ default: () => null }));
vi.mock('@/components/CancelRegistrationDialog', () => ({ default: () => null, registrationCancelledToast: vi.fn() }));
vi.mock('@/components/EventPhotoCarousel', () => ({ default: ({ children }: { children?: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/OrganizerPopover', () => ({ default: ({ organizer }: { organizer: { name: string } }) => <span>{organizer.name}</span> }));

const event = {
  id: 'e1',
  title: 'Board games night',
  description: 'Bring a friend.',
  date: new Date(Date.now() + 86400000),
  time: '19:00',
  location: 'Café Porto',
  vibe: 'social',
  participants: [],
  organizer: { id: 'o1', name: 'Games Club', type: 'company', rating: 5, reviewCount: 1 },
  imageUrl: 'https://example.com/a.jpg',
  priceLabel: '€5',
} as unknown as Event;

const renderCard = (layout?: 'default' | 'feature') =>
  render(
    <MemoryRouter>
      <EventCard event={event} layout={layout} />
    </MemoryRouter>,
  );

describe('event card layouts', () => {
  it('fills the height of its row, with the organiser straight under the title', () => {
    const { container } = render(<MemoryRouter><EventCard event={event} /></MemoryRouter>);
    expect(container.firstElementChild!.className).toContain('h-full');
    expect(screen.getByText('Board games night', { selector: 'h3' }).nextElementSibling!.textContent).toBe('Games Club');
  });

  it('the regular card shows the title, organiser, description, wishlist and share', () => {
    renderCard();
    expect(screen.getByText('Board games night', { selector: 'h3' })).toBeTruthy();
    expect(screen.getByText('Games Club')).toBeTruthy();
    expect(screen.getByText('Bring a friend.')).toBeTruthy();
    expect(screen.getByLabelText('Save to wishlist')).toBeTruthy();
    expect(screen.getByLabelText('Share Board games night')).toBeTruthy();
  });

  it('puts the vibe on the first line, who it is for under it, and the price apart at the right', () => {
    const { container } = render(
      <MemoryRouter>
        <EventCard event={{ ...event, lgbtqFriendly: true, petFriendly: true }} />
      </MemoryRouter>,
    );
    const second = container.querySelector('[data-pills]')!;
    expect(second.textContent).toBe('LGBTQ+ friendlyPet friendly');
    expect(second.previousElementSibling!.textContent).toContain('Social');
    const price = container.querySelector('[data-price]')!;
    expect(price.textContent).toBe('€5');
    expect(price.parentElement!.className).toContain('items-end');
    expect(price.parentElement!.className).not.toContain('overflow-hidden');
  });

  it('the feature card keeps only the essentials', () => {
    renderCard('feature');
    expect(screen.getByText('Board games night', { selector: 'h3' })).toBeTruthy();
    expect(screen.getByText('Games Club')).toBeTruthy();
    expect(screen.queryByText('Bring a friend.')).toBeNull();
    expect(screen.queryByLabelText('Save to wishlist')).toBeNull();
    expect(screen.queryByLabelText('Share Board games night')).toBeNull();
    expect(screen.getAllByText('View more').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'Invite a friend' }).length).toBeGreaterThan(0);
  });

  it('the feature photo carries the labels, title, organiser, date and place', () => {
    const { container } = renderCard('feature');
    const photo = container.querySelector('img')!.closest('div')!;
    for (const text of ['Board games night', 'Games Club', '€5', '19:00', 'Café Porto']) {
      expect(photo.textContent).toContain(text);
    }
    expect(photo.textContent).not.toContain('View more');
  });

  it('only the feature card offers an invite before you are going', () => {
    renderCard();
    expect(screen.queryByRole('button', { name: 'Invite a friend' })).toBeNull();
  });
});
