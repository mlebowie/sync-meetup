import { describe, it, expect } from 'vitest';
import { matchesTypeahead } from '@/lib/typeaheadSearch';
import { NATIONALITIES } from '@/lib/onboardingData';

const opts = NATIONALITIES.map(n => ({ value: n.name, label: n.name, sub: n.country, searchText: `${n.country} ${n.code}` }));
const find = (q: string) => opts.filter(o => matchesTypeahead(o, q)).map(o => o.label);

describe('typeahead accent-insensitive search', () => {
  it('matches without accents', () => {
    expect(find('sao tome')).toContain('São Toméan');
    expect(find('cote d')).toContain('Ivorian');
    expect(find('burkinabe')).toContain('Burkinabé');
  });
  it('still matches with accents and any case', () => {
    expect(find('SÃO TOMÉ')).toContain('São Toméan');
    expect(find('tunis')).toEqual(['Tunisian']);
  });
  it('accent-free query matches accented neighbourhoods', () => {
    expect(matchesTypeahead({ value: 'Campanhã', label: 'Campanhã' }, 'campanha')).toBe(true);
  });
});
