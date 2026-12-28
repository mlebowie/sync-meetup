import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import PartnerCardDeck from '@/components/PartnerCardDeck';

describe('partner cards on a phone', () => {
  it('opens on the host card and nudges the next event until the first swipe', () => {
    const { container } = render(<PartnerCardDeck host={<p>Host</p>} events={[<p key="1">Event one</p>, <p key="2">Event two</p>]} />);
    const cards = [...container.querySelectorAll('[data-card]')];
    expect(cards.map(c => c.textContent)).toEqual(['Host', 'Event one', 'Event two']);
    expect(screen.getByRole('button', { name: 'Show about the host' })).toHaveAttribute('aria-current', 'true');
    expect(cards.map(c => c.classList.contains('animate-swipe-nudge'))).toEqual([false, true, false]);

    const track = container.querySelector('.snap-x')!;
    track.scrollLeft = 30;
    fireEvent.scroll(track);
    expect(container.querySelector('.animate-swipe-nudge')).toBeNull();
  });
});
