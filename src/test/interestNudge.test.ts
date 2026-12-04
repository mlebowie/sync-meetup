import { describe, it, expect, beforeEach } from 'vitest';
import {
  VIEWS_TO_OFFER,
  declineInterest,
  interestForCategory,
  interestToOffer,
  markOffered,
  recordEventView,
  recordFilterView,
} from '@/lib/interestNudge';

const mine = ['games', 'tech-ai'];
const dance = (n: number) => ({ id: `dance-${n}`, category: 'Dance' });

describe('browsing feeds curation', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('maps an event category to its interest', () => {
    expect(interestForCategory('Dance')).toBe('dance');
    expect(interestForCategory('Music & live events')).toBe('music-live');
    expect(interestForCategory('Something else')).toBeNull();
  });

  it('offers an interest after 3 looks, not before', () => {
    recordEventView(dance(1), mine);
    recordEventView(dance(2), mine);
    expect(interestToOffer(mine)).toBeNull();
    recordEventView(dance(3), mine);
    expect(VIEWS_TO_OFFER).toBe(3);
    expect(interestToOffer(mine)).toBe('dance');
  });

  it('opening the same event again, or filtering twice in a day, counts once', () => {
    recordEventView(dance(1), mine);
    recordEventView(dance(1), mine);
    recordFilterView(['dance'], mine);
    recordFilterView(['dance'], mine);
    expect(interestToOffer(mine)).toBeNull();
    recordEventView(dance(2), mine);
    expect(interestToOffer(mine)).toBe('dance');
  });

  it("never offers one of the member's own interests", () => {
    [1, 2, 3].forEach(n => recordEventView({ id: `g${n}`, category: 'Games' }, mine));
    expect(interestToOffer(mine)).toBeNull();
  });

  it('asks once per visit, at most twice in all, and never after "Not now"', () => {
    [1, 2, 3].forEach(n => recordEventView(dance(n), mine));
    markOffered('dance');
    expect(interestToOffer(mine)).toBeNull(); // same visit

    sessionStorage.clear(); // next visit
    expect(interestToOffer(mine)).toBe('dance');
    markOffered('dance');
    sessionStorage.clear();
    expect(interestToOffer(mine)).toBeNull(); // ignored twice: stop

    [1, 2, 3].forEach(n => recordEventView({ id: `m${n}`, category: 'Music & live events' }, mine));
    declineInterest('music-live');
    expect(interestToOffer(mine)).toBeNull();
  });

  it('stops once the interest has been added', () => {
    [1, 2, 3].forEach(n => recordEventView(dance(n), mine));
    expect(interestToOffer([...mine, 'dance'])).toBeNull();
  });
});
