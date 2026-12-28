import { describe, it, expect } from 'vitest';
import { mapUrl } from '@/lib/mapUrl';

const query = (location: string, venueName?: string) => {
  const url = mapUrl({ location, venueName });
  return url && new URL(url).searchParams.get('query');
};

describe('View on map', () => {
  it('looks up the venue with its address, without repeating the name', () => {
    expect(query('Rua do Duque de Saldanha 186, 4300-461 Porto', 'Cozy Yoga Porto')).toBe(
      'Cozy Yoga Porto, Rua do Duque de Saldanha 186, 4300-461 Porto',
    );
    expect(query('Maria Pistolas, Porto', 'Maria Pistolas')).toBe('Maria Pistolas, Porto');
    expect(query('Porto', 'Pals')).toBe('Pals, Porto');
    expect(query("The Baron's Hall & Gallery, Vila Nova de Gaia")).toBe("The Baron's Hall & Gallery, Vila Nova de Gaia");
  });

  it('has no map when there is no exact place', () => {
    expect(query('Porto, Portugal')).toBeNull();
    expect(query('Porto', 'Porto')).toBeNull();
    expect(query('Location not specified yet, Porto', 'Location not specified yet')).toBeNull();
    expect(query('Fânzeres, Gondomar', 'Location to be revealed')).toBeNull();
    expect(query('Bonfim, Porto', 'Private Home')).toBeNull();
  });
});
