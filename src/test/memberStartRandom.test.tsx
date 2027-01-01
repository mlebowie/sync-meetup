import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import MemberStartSection from '@/components/MemberStartSection';
import { Event } from '@/types/event';

const make = (id: string, title: string, goodFirstEvent: boolean) =>
  ({ id, title, goodFirstEvent, date: new Date(Date.now() + 86400000), tags: [], category: 'Sports', description: '', vibe: 'chill', participants: [], maxParticipants: 0, currentParticipants: 0 }) as unknown as Event;
const events = [make('a', 'Easy coffee', true), make('b', 'Padel night', false)];

vi.mock('@/context/EventsContext', () => ({ useEvents: () => ({ events, loading: false }) }));
vi.mock('@/context/AttendingContext', () => ({ useAttending: () => ({ isAttending: () => false, getAttendingEvents: () => [] }) }));
vi.mock('@/context/ActivityHistoryContext', () => ({ useActivityHistory: () => ({ tags: [], isConnected: () => false }) }));
vi.mock('@/hooks/useBeenToAnEvent', () => ({ useBeenToAnEvent: () => false }));
vi.mock('@/components/EventCard', () => ({ default: ({ event }: { event: { title: string } }) => <p>{event.title}</p> }));

describe('random pick for new members', () => {
  it('sits above the card, swaps the event and goes back', () => {
    render(<MemberStartSection profileInterests={[]} onAttend={vi.fn()} />);
    const button = screen.getByRole('button', { name: 'Choose a random activity for me' });
    const card = screen.getByText('Easy coffee');
    expect(button.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(button);
    expect(screen.getByText('Padel night')).toBeTruthy();
    expect(screen.getByText('Something different')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('Easy coffee')).toBeTruthy();
    expect(screen.getByText('A good place to start')).toBeTruthy();
  });
});
