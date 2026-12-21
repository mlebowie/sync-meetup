import { describe, it, expect } from 'vitest';
import { datesLine, eventsOfPartner, neighbourhoodOf, partnerPills } from '@/lib/communityPartners';
import { venueLine } from '@/lib/venueLine';
import { Event } from '@/types/event';

const p = (name: string) => ({ name, bio: null, neighbourhood: null });
const ev = (day: number, over: Partial<Event> = {}) =>
  ({ id: `${day}`, date: new Date(Date.UTC(2030, 0, day, 11)), recurrence: 'weekly', ...over }) as Event;

describe('community partner pills', () => {
  it('keeps partners with no events, after those with events, never twice, spelled as in the partner list', () => {
    expect(partnerPills(['healing house'], [p('Fisga'), p('Healing House'), p('Art Picnic')])).toEqual([
      'Healing House',
      'Art Picnic',
      'Fisga',
    ]);
  });

  it('shares one pill and one event list between two names of the same organiser', () => {
    const can = { ...p('Can Run Club'), other_names: ['Can Track Club'] };
    const run = ev(5, { organizer: { name: 'Can Run Club' } as Event['organizer'] });
    const track = ev(6, { organizer: { name: 'Can Track Club' } as Event['organizer'] });
    expect(partnerPills(['Can Track Club', 'Can Run Club'], [can])).toEqual(['Can Run Club']);
    expect(eventsOfPartner([run, track, ev(7)], 'Can Run Club', [can])).toEqual([run, track]);
  });

  it('matches a partner to their events whatever the spelling', () => {
    const mine = ev(5, { organizer: { name: 'Can Track  club' } as Event['organizer'] });
    expect(eventsOfPartner([mine, ev(6)], 'Can Track Club')).toEqual([mine]);
  });
});

describe('host card lines', () => {
  it('counts dates and names the day only when all repeat weekly on it', () => {
    expect(datesLine([])).toBe('No upcoming events right now');
    expect(datesLine([ev(5), ev(12)])).toBe('2 upcoming dates · Every Saturday');
    expect(datesLine([ev(5), ev(13)])).toBe('2 upcoming dates');
    expect(datesLine([ev(5, { recurrence: 'one-off' })])).toBe('1 upcoming date');
  });

  it('says various locations when events are in several neighbourhoods', () => {
    expect(neighbourhoodOf([ev(1, { neighbourhood: 'Foz' }), ev(2)])).toBe('Foz');
    expect(neighbourhoodOf([ev(1, { neighbourhood: 'Foz' }), ev(2, { neighbourhood: 'Bonfim' })])).toBe('Various locations');
    expect(neighbourhoodOf([ev(1)])).toBeNull();
  });
});

describe('venue line on the card', () => {
  it('adds the neighbourhood when known, else keeps the address', () => {
    expect(venueLine({ location: 'Rua do Ouro 264', venueName: 'MXM Art Center', neighbourhood: 'Foz' })).toBe('MXM Art Center · Foz');
    expect(venueLine({ location: 'Rua do Ouro 264', venueName: 'MXM Art Center' })).toBe('Rua do Ouro 264');
  });
});
