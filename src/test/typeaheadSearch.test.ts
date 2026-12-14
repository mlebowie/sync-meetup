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

import { neighbourhoodOptions, cityOfNeighbourhood } from '@/lib/onboardingData';

describe('neighbourhood search across cities', () => {
  const search = (city: string, q: string) => {
    const { options, searchOnlyOptions } = neighbourhoodOptions(city);
    return [...options, ...searchOnlyOptions].filter(o => matchesTypeahead(o, q)).map(o => o.label);
  };
  it('finds Matosinhos neighbourhoods when Porto is the chosen city', () => {
    expect(search('Porto', 'matosinhos')).toContain('Matosinhos (centre)');
    expect(search('Porto', 'leca')).toEqual(expect.arrayContaining(['Leça da Palmeira', 'Leça do Balio']));
  });
  it('still finds them when Matosinhos is the chosen city', () => {
    expect(search('Matosinhos', 'matosinhos')).toContain('Matosinhos (centre)');
  });
  it('maps a picked neighbourhood back to its city', () => {
    expect(cityOfNeighbourhood('Leça da Palmeira')).toBe('Matosinhos');
    expect(cityOfNeighbourhood('Cedofeita')).toBe('Porto');
    expect(cityOfNeighbourhood('Somewhere else')).toBeNull();
  });
});
