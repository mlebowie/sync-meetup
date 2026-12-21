import { describe, it, expect } from 'vitest';
import { formatPick, type PhotonFeature } from '@/components/AddressSuggest';

const f = (properties: PhotonFeature['properties'], coords: [number, number] = [-8.61, 41.15]): PhotonFeature => ({
  geometry: { coordinates: coords },
  properties,
});

describe('formatPick', () => {
  it('writes a venue address in the Portuguese order and keeps the venue name', () => {
    expect(
      formatPick(f({ name: 'Maria Pistolas', street: 'Praça Dona Filipa de Lencastre', housenumber: '175', postcode: '4050-259', city: 'Porto', osm_key: 'amenity', type: 'house' })),
    ).toEqual({ address: 'Praça Dona Filipa de Lencastre 175, 4050-259 Porto', name: 'Maria Pistolas', lat: 41.15, lng: -8.61 });
  });

  it('gives no venue name for a street', () => {
    expect(formatPick(f({ name: 'Rua de Cedofeita', postcode: '4050-180', city: 'Porto', osm_key: 'highway', type: 'street' }))).toEqual({
      address: 'Rua de Cedofeita, 4050-180 Porto',
      name: null,
      lat: 41.15,
      lng: -8.61,
    });
  });

  it('uses the place name when there is no street', () => {
    expect(formatPick(f({ name: 'Jardim do Morro', city: 'Vila Nova de Gaia', osm_key: 'leisure', type: 'other' }))?.address).toBe(
      'Jardim do Morro, Vila Nova de Gaia',
    );
  });

  it('skips a result with nothing to show', () => {
    expect(formatPick(f({ city: 'Porto' }))).toBeNull();
  });
});
