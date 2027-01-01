import { describe, expect, it } from 'vitest';
import { alsoOnLinks, ticketUrl } from '@/lib/ticketing';

const listing = 'https://www.agenda-porto.pt/en/seccao/talks/';

describe('registration link', () => {
  it("uses the curator's link before the collected listing", () => {
    expect(ticketUrl({ registerUrl: 'https://organiser.example/join', sourceUrl: listing })).toBe('https://organiser.example/join');
    expect(ticketUrl({ sourceUrl: listing })).toBe(listing);
  });
  it('drops Agenda Porto from "Also on" once a registration link is set', () => {
    const alsoOn = [listing, 'https://lu.ma/a'];
    expect(alsoOnLinks({ alsoOn })).toEqual(alsoOn);
    expect(alsoOnLinks({ alsoOn, registerUrl: 'https://organiser.example/join' })).toEqual(['https://lu.ma/a']);
  });
});
