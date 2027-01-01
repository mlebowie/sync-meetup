import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Event } from '@/types/event';

const DAY = 86_400_000;
const ev = (id: string, title: string, daysAgo: number, extra: Partial<Event> = {}) =>
  ({ id, title, date: new Date(Date.now() - daysAgo * DAY), category: 'Health & wellness', location: 'Porto', tags: [], participants: [], imageUrl: '', ...extra }) as unknown as Event;

const db = vi.hoisted(() => ({ userId: 'me', attendance: new Map(), events: new Map(), signals: [], connections: new Map() }));
vi.mock('@/lib/connectionsDb', () => ({ useConnectionsDb: () => db, isDbId: () => true, sendTagsDb: vi.fn() }));
vi.mock('@/context/EventsContext', () => ({ useEvents: () => ({ events: [], allEvents: [] }) }));
vi.mock('@/context/EventMediaContext', () => ({ useEventMedia: () => ({ photosFor: () => [] }) }));
vi.mock('@/context/AttendingContext', () => ({ useAttending: () => ({ getAttendingEvents: () => [] }) }));
import { ActivityHistoryProvider } from '@/context/ActivityHistoryContext';
import MomentumPanel from '@/components/MomentumPanel';
import ActivityFeed from '@/components/ActivityFeed';
import ActivityLogCard from '@/components/ActivityLogCard';

const fill = (events: Event[], missed: string[] = []) => {
  db.events = new Map(events.map(e => [e.id, e]));
  db.attendance = new Map(events.map(e => [e.id, { confirmed: false, didNotGo: missed.includes(e.id) }]));
};
const show = (ui: React.ReactNode) => render(<MemoryRouter><ActivityHistoryProvider>{ui}</ActivityHistoryProvider></MemoryRouter>);

describe('past events that have left the feed', () => {
  it('count in momentum and show in activity', () => {
    fill([ev('yin', 'Yin Yoga', 2), ev('run2', 'Run Club', 6, { seriesId: 'run' }), ev('run1', 'Run Club', 20, { seriesId: 'run' }), ev('old', 'Old Dinner', 45), ev('no', 'Missed', 3)], ['no']);
    show(<><MomentumPanel /><ActivityFeed /></>);
    expect(screen.getByText('3')).toBeInTheDocument(); // within 30 days, without the one they missed
    expect(screen.getByText('events in the last 30 days')).toBeInTheDocument();
    expect(screen.getByText("You've been 2 times")).toBeInTheDocument();
    expect(screen.getByText('Yin Yoga')).toBeInTheDocument();
    expect(screen.getByText('Old Dinner')).toBeInTheDocument();
    expect(screen.queryByText('Missed')).not.toBeInTheDocument();
    expect(screen.getAllByText(/^2nd time$/)).toHaveLength(1);
    expect(screen.queryByText('Find your first event')).not.toBeInTheDocument();
  });

  it('tick the first step on the profile', () => {
    fill([ev('yin', 'Yin Yoga', 2)]);
    show(<ActivityLogCard />);
    expect(screen.getByText('1 of 3 steps done')).toBeInTheDocument();
    expect(screen.getByText('You went to Yin Yoga')).toBeInTheDocument();
  });

  it('still invite someone with none to find their first', () => {
    fill([]);
    show(<MomentumPanel />);
    expect(screen.getByText('Find your first event')).toBeInTheDocument();
  });
});
