import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import FeedSetupBanner, { AUTO_TOUR_DELAY_MS } from '@/components/FeedSetupBanner';
import { START_FILTER_TOUR_EVENT, getFilterTourState, resetFilterTour, shouldAutoStartTour } from '@/lib/filterTour';

describe('Feed banner after onboarding', () => {
  let starts = 0;
  const onStart = () => { starts += 1; };

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    sessionStorage.clear();
    starts = 0;
    window.addEventListener(START_FILTER_TOUR_EVENT, onStart);
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  });
  afterEach(() => {
    window.removeEventListener(START_FILTER_TOUR_EVENT, onStart);
    vi.useRealTimers();
  });

  it('opens at the top, shows the banner first, then starts the tour on its own', () => {
    resetFilterTour();
    render(<FeedSetupBanner interests={['games']} />);
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0 });
    expect(screen.getByText(/Your feed is set to/)).toBeTruthy();
    expect(starts).toBe(0);

    act(() => { vi.advanceTimersByTime(AUTO_TOUR_DELAY_MS); });
    expect(starts).toBe(1);
    expect(screen.queryByText(/Your feed is set to/)).toBeNull();
    expect(shouldAutoStartTour()).toBe(false);
  });

  it('"Got it" skips the tour before it starts', () => {
    resetFilterTour();
    render(<FeedSetupBanner interests={['games']} />);
    fireEvent.click(screen.getByText('Got it'));
    act(() => { vi.advanceTimersByTime(AUTO_TOUR_DELAY_MS * 2); });
    expect(starts).toBe(0);
    expect(getFilterTourState()).toBe('skipped');
  });

  it('"Show me" starts it straight away, only once', () => {
    resetFilterTour();
    render(<FeedSetupBanner interests={['games']} />);
    fireEvent.click(screen.getByText('Show me'));
    act(() => { vi.advanceTimersByTime(AUTO_TOUR_DELAY_MS * 2); });
    expect(starts).toBe(1);
  });

  it('on a normal visit the banner waits for the member and does not scroll', () => {
    render(<FeedSetupBanner interests={['games']} />);
    act(() => { vi.advanceTimersByTime(AUTO_TOUR_DELAY_MS * 2); });
    expect(starts).toBe(0);
    expect(window.scrollTo).not.toHaveBeenCalled();
    expect(screen.getByText(/Your feed is set to/)).toBeTruthy();
  });
});
