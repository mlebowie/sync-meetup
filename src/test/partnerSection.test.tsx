import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import FeaturedPartnerSection from '@/components/FeaturedPartnerSection';
import { Event } from '@/types/event';

const soon = (id: string, organiser: string, days: number) =>
  ({
    id,
    title: id,
    partner: true,
    organizer: { name: organiser },
    recurrence: 'one-off',
    date: new Date(Date.now() + days * 86400000),
  }) as unknown as Event;

const events = [soon('Sound bath', 'Healing House', 1), soon('Cacao', 'Healing House', 2), soon('Easy run', 'Can Run Club', 1)];
vi.mock('@/context/EventsContext', () => ({ useEvents: () => ({ events, isLive: true }) }));
vi.mock('@/components/EventCard', () => ({ default: ({ event }: { event: Event }) => <p>{event.title}</p> }));
vi.mock('@/lib/communityPartners', async original => ({
  ...(await original<typeof import('@/lib/communityPartners')>()),
  loadCommunityPartners: async () => [{ name: 'Fisga', bio: 'A creative hub.', neighbourhood: 'Bonfim' }],
}));

describe('community partners section', () => {
  it('shows a card for every partner and no events until one is picked by name', async () => {
    render(<FeaturedPartnerSection onAttend={() => {}} />);
    await screen.findByLabelText('About Fisga');
    expect(screen.getAllByLabelText(/^About /).map(a => a.getAttribute('aria-label'))).toEqual([
      'About Healing House',
      'About Can Run Club',
      'About Fisga',
    ]);
    expect(screen.queryByText('Sound bath')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Healing House: see their events' }));
    expect(screen.getAllByLabelText(/^About /)).toHaveLength(1);
    expect(screen.getByText('Sound bath')).toBeInTheDocument();
    expect(screen.getByText('Cacao')).toBeInTheDocument();
    expect(screen.queryByText('Easy run')).toBeNull();
    expect(screen.getByRole('button', { name: 'Healing House', pressed: true })).toBeInTheDocument();
  });
});
