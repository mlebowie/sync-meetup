import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import MemberStartSection from '@/components/MemberStartSection';
import { mockEvents } from '@/data/mockData';

vi.mock('@/context/EventsContext', () => ({ useEvents: () => ({ events: mockEvents, loading: true }) }));
vi.mock('@/context/AttendingContext', () => ({ useAttending: () => ({ isAttending: () => false, getAttendingEvents: () => [] }) }));
vi.mock('@/context/ActivityHistoryContext', () => ({ useActivityHistory: () => ({ tags: [], isConnected: () => false }) }));
vi.mock('@/components/EventCard', () => ({ default: ({ event }: { event: { title: string } }) => <p>{event.title}</p> }));

describe('first-event card while events load', () => {
  it('shows a placeholder, never a sample event', () => {
    render(<MemberStartSection profileInterests={[]} onAttend={vi.fn()} />);
    expect(screen.getByLabelText('Your start in Porto').getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByText(/good place to start|You're going/)).toBeNull();
    expect(screen.queryByText('Sunset Meditation Circle')).toBeNull();
  });
});
