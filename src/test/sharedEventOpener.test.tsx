import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';

const event = { id: 'abc', title: 'Board games night' };
vi.mock('@/context/EventsContext', () => ({ useEvents: () => ({ allEvents: [event], events: [event], loading: false }) }));
// Stands in for the card, whose open details put the event's link in the address bar.
vi.mock('@/components/EventCard', async () => {
  const { useEffect } = await import('react');
  const { showEventAddress } = await import('@/lib/eventAddress');
  return {
    default: ({ event }: { event: { id: string; title: string } }) => {
      useEffect(() => showEventAddress(event.id), [event.id]);
      return <p>{event.title}</p>;
    },
  };
});
import SharedEventOpener from '@/components/SharedEventOpener';

beforeEach(() => window.history.replaceState(null, '', '/?event=abc'));

it("keeps a shared event's link in the address bar while it is open", async () => {
  render(<BrowserRouter><SharedEventOpener guest /></BrowserRouter>);
  await screen.findByText('Board games night');
  expect(`${window.location.pathname}${window.location.search}`).toBe('/?event=abc');
});
