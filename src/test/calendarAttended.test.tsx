import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Event } from '@/types/event';
import { pickAttendedEvents } from '@/lib/attendedEvents';

const HOUR = 3600_000;
const ev = (id: string, title: string, startsInHours: number, extra: Partial<Event> = {}) =>
  ({
    id, title, date: new Date(Date.now() + startsInHours * HOUR), time: '19:00', category: 'Health & wellness',
    location: 'Porto', venueName: 'Cozy Yoga Porto', imageUrl: `https://x.test/${id}.png`, tags: [], participants: [], ...extra,
  }) as unknown as Event;

const YIN = '420d96fc-7723-429e-bc58-2b1543755984';
const OLD = '3ba7003e-2e2b-4215-b20f-6f13f4819e1f';
const NEXT = 'a46bcea5-0e8b-4745-b265-9453166055da';

const db = vi.hoisted(() => ({ registeredEvents: [] as unknown[], toTag: [] as unknown[] }));
const activity = vi.hoisted(() => ({ history: [] as unknown[], testOn: false }));
vi.mock('@/lib/connectionsDb', () => ({ useConnectionsDb: () => db, isDbId: (id: string) => id.length === 36 }));
vi.mock('@/context/ActivityHistoryContext', () => ({ useActivityHistory: () => activity }));
vi.mock('@/context/EventsContext', () => ({ useEvents: () => ({ allEvents: [] }) }));
vi.mock('@/context/WishlistContext', () => ({ useWishlist: () => ({ getWishlistedEvents: () => [] }) }));
vi.mock('@/lib/userProfile', async original => ({
  ...(await original<typeof import('@/lib/userProfile')>()),
  getUserProfile: () => ({ email: 'a@b.c' }),
}));
vi.mock('@/components/Header', () => ({ default: () => null }));
vi.mock('@/components/EventCard', () => ({ default: () => null }));
vi.mock('@/components/ComingUpSection', () => ({ default: () => null }));
vi.mock('@/components/CheckedInSection', () => ({ default: () => null }));
vi.mock('@/components/PostEventReflectionDialog', () => ({ default: () => null }));
import CalendarPage from '@/pages/CalendarPage';

const show = () => render(<MemoryRouter><CalendarPage /></MemoryRouter>);

describe('attended events on the calendar', () => {
  it('keeps past registrations, newest first, and leaves out upcoming and running ones', () => {
    const list = [
      ev(OLD, 'Run', -400), ev(NEXT, 'Sunset', 80), ev(YIN, 'Yin', -4), ev('m', 'Market', -20, { endDate: new Date(Date.now() + 20 * HOUR) }),
    ];
    expect(pickAttendedEvents(list).map(e => e.title)).toEqual(['Yin', 'Run']);
  });

  it('shows an ended event that has left the feed; rating only while its window is open', () => {
    db.registeredEvents = [ev(OLD, 'Christmas Run', -400), ev(YIN, 'Last Yin Yoga of the Year', -4)];
    db.toTag = [{ eventId: YIN }];
    show();
    expect(screen.getByText('Last Yin Yoga of the Year')).toBeInTheDocument();
    expect(screen.getByAltText('Last Yin Yoga of the Year')).toHaveAttribute('src', `https://x.test/${YIN}.png`);
    expect(screen.getByText('Christmas Run')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Rate, tag/ })).toHaveLength(1);
  });

  it('puts real events before the demo ones in admin test mode', () => {
    activity.testOn = true;
    activity.history = ['a', 'b', 'c'].map(id => ({ eventId: id, title: `Demo ${id}`, category: 'Sports', coAttendeeIds: [], date: new Date() }));
    db.registeredEvents = [ev(YIN, 'Last Yin Yoga of the Year', -4)];
    const { container } = show();
    const titles = [...container.querySelectorAll('p.font-medium.text-sm')].map(p => p.textContent);
    expect(titles).toEqual(['Last Yin Yoga of the Year', 'Demo a', 'Demo b']);
  });
});
