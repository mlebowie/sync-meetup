import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { showEventAddress } from '@/lib/eventAddress';

const address = () => `${window.location.pathname}${window.location.search}`;
const canonical = () => document.querySelector<HTMLLinkElement>('link[rel="canonical"]')!.href;

describe('address bar while an event is open', () => {
  beforeEach(() => {
    document.head.innerHTML = '<link rel="canonical" href="https://www.sync-meetup.app/">';
  });
  afterEach(() => window.history.replaceState(null, '', '/'));

  it("holds the event's link, then the page's own address again", () => {
    window.history.replaceState({ key: 'a' }, '', '/calendar?tab=saved');
    const close = showEventAddress('abc');
    expect(address()).toBe('/?event=abc');
    expect(canonical()).toBe('https://www.sync-meetup.app/?event=abc');
    expect(window.history.state).toEqual({ key: 'a' });
    close();
    expect(address()).toBe('/calendar?tab=saved');
    expect(canonical()).toBe('https://www.sync-meetup.app/');
  });

  it('leaves the home page behind when opened from a shared link', () => {
    window.history.replaceState(null, '', '/?event=abc');
    showEventAddress('abc')();
    expect(address()).toBe('/');
  });

  it('does not touch the address after moving to another page', () => {
    const close = showEventAddress('abc');
    window.history.pushState(null, '', '/privacy');
    close();
    expect(address()).toBe('/privacy');
    expect(canonical()).toBe('https://www.sync-meetup.app/');
  });
});
