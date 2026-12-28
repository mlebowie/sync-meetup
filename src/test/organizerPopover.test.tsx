import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import OrganizerPopover from '@/components/OrganizerPopover';
import { Organizer } from '@/types/event';

vi.mock('@/context/EventsContext', () => ({ useEvents: () => ({ events: [] }) }));

const organizer: Organizer = {
  id: 'o1', name: 'Cozy Yoga', type: 'company', rating: 0, reviewCount: 0, eventsHosted: 0, location: 'Porto, Portugal',
  social: { website: 'https://www.cozyyogaporto.com', instagram: 'cozy.yoga.porto' },
};

vi.setConfig({ testTimeout: 20000 });

describe('organiser pop-up on an event card', () => {
  it('opens their profile, with their links in a new window, without opening the card', () => {
    const openCard = vi.fn();
    render(<div onClick={openCard}><OrganizerPopover organizer={organizer} /></div>);
    fireEvent.click(screen.getByRole('button', { name: 'by Cozy Yoga' }));
    fireEvent.click(screen.getByRole('button', { name: 'Learn more about Cozy Yoga' }));

    expect(screen.getByRole('dialog', { name: 'Cozy Yoga' })).toBeInTheDocument();
    const website = screen.getByRole('link', { name: /Cozy Yoga's website/ });
    expect(website).toHaveAttribute('href', 'https://www.cozyyogaporto.com');
    expect(website).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: /on Instagram/ })).toHaveAttribute('href', 'https://www.instagram.com/cozy.yoga.porto/');
    fireEvent.click(screen.getByText('Testimonials'));
    expect(openCard).not.toHaveBeenCalled();
  });
});
