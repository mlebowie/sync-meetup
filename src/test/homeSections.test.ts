import { describe, it, expect } from 'vitest';
import { homeLayout, moveInLayout, placesFromLayout, sectionId, rowToSection, type HomeSection } from '@/lib/homeSections';
import { spotlightEvents } from '@/lib/spotlight';
import { Event } from '@/types/event';

const sec = (id: string, afterSection: HomeSection['afterSection'], position = 0): HomeSection => ({
  id, headline: id, subheading: '', interestIds: [], eventIds: [], afterSection, position,
});
const names = (items: ReturnType<typeof homeLayout>) =>
  items.map((it) => (it.kind === 'section' ? `+${it.section.id}` : it.anchor));

describe('homefeed layout', () => {
  it('places added sections after their built-in section, in order', () => {
    const layout = homeLayout([sec('b', 'partners', 1), sec('a', 'partners', 0), sec('top', 'start')]);
    expect(names(layout)).toEqual(['+top', 'member-start', 'partners', '+a', '+b', 'friends-love', 'recommended', 'just-added', 'popular']);
  });

  it('moves a section past built-in and added sections, and reads the new spots back', () => {
    let layout = homeLayout([sec('a', 'partners', 0), sec('b', 'partners', 1)]);
    layout = moveInLayout(layout, 'b', -1); // above a
    layout = moveInLayout(layout, 'b', -1); // above partners
    expect(names(layout).slice(0, 4)).toEqual(['member-start', '+b', 'partners', '+a']);
    const places = placesFromLayout(layout);
    expect(places.get('b')).toEqual({ afterSection: 'member-start', position: 0 });
    expect(places.get('a')).toEqual({ afterSection: 'partners', position: 0 });
    layout = moveInLayout(layout, 'b', -1);
    layout = moveInLayout(layout, 'b', -1); // already first: stays
    expect(placesFromLayout(layout).get('b')).toEqual({ afterSection: 'start', position: 0 });
  });

  it('makes a readable, unique id from the title', () => {
    expect(sectionId('Get Race Ready!', [])).toBe('get-race-ready');
    expect(sectionId('Get Race Ready!', ['get-race-ready'])).toBe('get-race-ready-2');
    expect(sectionId('Café à Noite', [])).toBe('cafe-a-noite');
  });

  it('keeps the events listed in the code for Get Race Ready!', () => {
    const s = rowToSection({ id: 'race-ready-2026', headline: 'Get Race Ready!', subheading: '', interest_ids: ['sports'], after_section: 'partners', position: 0, active: true });
    expect(s.eventIds.length).toBeGreaterThan(0);
    expect(s.interestIds).toEqual(['sports']);
  });

  it('shows a section with no interests to every member', () => {
    const ev = { id: 'x', date: new Date('2026-12-30T10:00:00Z'), sections: ['open'] } as unknown as Event;
    expect(spotlightEvents(sec('open', 'partners'), [ev], [], Date.parse('2026-12-21T00:00:00Z')).map((e) => e.id)).toEqual(['x']);
  });
});
