import { describe, expect, it } from 'vitest';
import { isLookSharpMeetup, lookSharpLinks, parseLookSharpEvent } from '../../supabase/functions/scrape-events/looksharp';

const TODAY = '2027-01-01';
const URL = 'https://www.look-sharp.net/events/p/x';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const option = (attributes: Record<string, string>, value: string, soldOut = false) => ({ attributes, price: { currency: 'EUR', value }, soldOut });
const page = (title: string, description: string, variants: unknown[]) =>
  `<meta property="og:image" content="http://static1.squarespace.com/a/1.png?format=1500w"/>
   <div class="product-detail" data-context="${esc(JSON.stringify({ product: { title, description, variants } }))}">`;
const read = (...args: Parameters<typeof page>) => parseLookSharpEvent(page(...args), URL, TODAY);
const short = (events: ReturnType<typeof read>) => events.map(e => [e.iso_date, e.time, e.price]);

describe("LOOK.Sharp's events page", () => {
  it('makes one event per date, whichever way the date is typed', () => {
    const events = read('COWORKING &amp; COFFEE', '<p>9:30 AM – 11:30 AM: focus</p>', [
      option({ Dates: 'Thursday 7, January | 9:30 - 12:00' }, '3.00'),
      option({ Dates: 'Thursday, 14 January | 9:30 - 12:00' }, '3.00'),
    ]);
    expect(short(events)).toEqual([['2027-01-07', '09:30–12:00', '€3'], ['2027-01-14', '09:30–12:00', '€3']]);
    expect(events[0]).toMatchObject({ title: 'COWORKING & COFFEE', image_url: 'https://static1.squarespace.com/a/1.png?format=1500w', sold_out: false });
  });

  it('groups ticket types and menus of one date, with the lowest price', () => {
    expect(short(read('Brunch', '<p>Time : 12:00-15:00</p>', [
      option({ D: 'Saturday, 16 January @ 12:00 Early Bird' }, '22.50'), option({ D: 'Saturday, 16 January @ 12:00 Standard' }, '25.00'),
    ]))).toEqual([['2027-01-16', '12:00–15:00', 'From €22.50']]);
    expect(short(read('Improv', '<p>Time: 20:30 - 22:00</p>', [
      option({ T: 'Friday, 15 January: Free Entry' }, '0.00'), option({ T: 'Friday, 15 January: €3 Supporter' }, '3.00'),
    ]))).toEqual([['2027-01-15', '20:30–22:00', 'Free']]);
    expect(short(read('Movie', '<p>Show Time: 19:00 Sharp</p>', [option({ D: 'Saturday, 30 January @ 19:00 Film', M: 'Burger' }, '22.00')])))
      .toEqual([['2027-01-30', '19:00', '€22']]);
  });

  it('reads the date from the description when the tickets have none', () => {
    expect(short(read('Mystery', '<p>Date: Saturday, 16 January<br>Time: Arrive from 19:15 for 19:30 Start! (19:30 - 22:30)</p>', [option({ SOUP: 'Pumpkin' }, '30.00')])))
      .toEqual([['2027-01-16', '19:30–22:30', '€30']]);
    expect(short(read('Workshop', '<p>When: SATURDAY, 23 JANUARY | 15:30-18:30 (3:30 - 6:30PM)</p>', [option({}, '20.00')])))
      .toEqual([['2027-01-23', '15:30–18:30', '€20']]);
  });

  it('skips past and unannounced dates, and says when a date is sold out', () => {
    expect(read('Talk', '<p>Wednesday, 16 December | 20:00-22:30</p>', [option({}, '3.00')])).toEqual([]);
    expect(read('Book club', '<p>Date: TBD: SATURDAY, JANUARY at 16:00</p>', [option({}, '0.00')])).toEqual([]);
    expect(parseLookSharpEvent("<p>We couldn't find the page</p>", URL, TODAY)).toEqual([]);
    expect(read('Full', '', [option({ D: 'Sunday, 10 January | 14:00 - 16:00' }, '3.00', true)])[0].sold_out).toBe(true);
  });

  it('finds the event links, and knows its Meetup group', () => {
    expect(lookSharpLinks('<a href="/events/p/a-1">A</a><a href="https://www.look-sharp.net/events/p/a-1">A</a><a href="/events/p/b">B</a>'))
      .toEqual(['https://www.look-sharp.net/events/p/a-1', 'https://www.look-sharp.net/events/p/b']);
    expect(isLookSharpMeetup('https://www.meetup.com/looksharp/events/1/')).toBe(true);
    expect(isLookSharpMeetup('https://www.meetup.com/indivisible-porto/events/1/')).toBe(false);
  });
});
