import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import EventCarousel from '@/components/EventCarousel';
import { Event } from '@/types/event';

vi.mock('@/components/EventCard', () => ({ default: ({ event }: { event: Event }) => <p>{event.title}</p> }));

describe('event carousel', () => {
  it('puts the host card before the events', () => {
    const events = ['One', 'Two'].map(title => ({ id: title, title }) as Event);
    render(<EventCarousel events={events} onAttend={() => {}} leading={<p>Host</p>} />);
    expect(screen.getAllByText(/^(Host|One|Two)$/).map(e => e.textContent)).toEqual(['Host', 'One', 'Two']);
  });
});
