import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import AttendancePanel, { attendanceWhen, ratingSummary, showRate } from '@/components/AttendancePanel';

const day = 86400000;
const past = new Date(Date.now() - 3 * day).toISOString();
const later = new Date(Date.now() + 3 * day).toISOString();

const rows = [
  {
    event_id: 'e1', title: 'Christmas Run', starts_at: past, organizer_name: 'Founders Running Club',
    registered: 3, turned_up: 2,
    attendees: [
      { user_id: 'u1', name: 'Ana Silva', photo: null, registered_at: past, confirmed_at: past },
      { user_id: 'u2', name: 'Rui Costa', photo: null, registered_at: past, confirmed_at: past },
      { user_id: 'u3', name: 'Mia Lopes', photo: null, registered_at: past, confirmed_at: null },
    ],
  },
  {
    event_id: 'e2', title: 'Bachata night', starts_at: later, organizer_name: null,
    registered: 1, turned_up: 0,
    attendees: [{ user_id: 'u4', name: null, photo: null, registered_at: past, confirmed_at: null }],
  },
];

const reviews = [
  { event_id: 'e1', rating: 'definitely', review: 'Great pace, lovely people', name: 'Ana Silva', photo: null, created_at: past },
  { event_id: 'e1', rating: 'maybe', review: null, name: 'Rui Costa', photo: null, created_at: past },
];

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: vi.fn((fn: string) => Promise.resolve({ data: fn === 'admin_event_reviews' ? reviews : fn === 'admin_match_blocks' ? [] : rows, error: null })),
  },
}));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));

describe('Attendance helpers', () => {
  it('formats Porto time and the show rate', () => {
    expect(attendanceWhen('2026-12-12T10:00:00Z')).toBe('Sat 12 Dec, 10:00');
    expect(showRate(3, 2)).toBe(67);
    expect(showRate(0, 0)).toBe(0);
  });
});

describe('AttendancePanel', () => {
  it('lists past events with turn-up and shows who checked in', async () => {
    render(<AttendancePanel />);
    expect(await screen.findByText('Christmas Run')).toBeInTheDocument();
    expect(screen.getByText('2 turned up (67%)')).toBeInTheDocument();
    expect(screen.queryByText('Bachata night')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Christmas Run'));
    expect(screen.getByText('Ana Silva')).toBeInTheDocument();
    expect(screen.getByText(/didn’t check in/)).toBeInTheDocument();
  });

  it('switches to upcoming events', async () => {
    render(<AttendancePanel />);
    fireEvent.click(await screen.findByText('Upcoming'));
    expect(screen.getByText('Bachata night')).toBeInTheDocument();
    expect(screen.queryByText(/turned up \(/)).not.toBeInTheDocument();
  });
});

describe('Reviews in the Attendance tab', () => {
  it('summarises ratings and shows each review when the event is opened', async () => {
    expect(ratingSummary(reviews as never)).toBe('Would bring a friend: 1 definitely, 1 maybe');
    render(<AttendancePanel />);
    expect(await screen.findByText('Would bring a friend: 1 definitely, 1 maybe')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Christmas Run'));
    expect(screen.getByText('“Great pace, lovely people”')).toBeInTheDocument();
  });
});
