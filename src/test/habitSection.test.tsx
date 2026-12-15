import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import FriendsLoveSection from '@/components/FriendsLoveSection';
import { Event } from '@/types/event';

const run = {
  id: 'run-1',
  title: 'Saturday Trail Run',
  category: 'Sports',
  tags: [],
  date: new Date(Date.now() + 2 * 86400000),
  recurrence: 'weekly',
  participants: [],
  live: true,
} as unknown as Event;

vi.mock('@/context/EventsContext', () => ({ useEvents: () => ({ events: [run] }) }));
// A brand-new member: no connections yet.
vi.mock('@/context/ActivityHistoryContext', () => ({ useActivityHistory: () => ({ connectionIds: new Set<string>() }) }));
vi.mock('@/components/EventCarousel', () => ({
  default: ({ events }: { events: Event[] }) => <ul>{events.map(e => <li key={e.id}>{e.title}</li>)}</ul>,
}));
vi.mock('@/components/ExpandableEventGrid', () => ({ default: () => null }));

describe('Build a new habit: new members', () => {
  it('shows recurring events to a member with no connections yet', () => {
    render(<FriendsLoveSection onAttend={vi.fn()} />);
    expect(screen.getByText('Build a new habit and find your people')).toBeInTheDocument();
    expect(screen.getByText('Saturday Trail Run')).toBeInTheDocument();
  });
});
