import { describe, it, expect } from 'vitest';
import { organizerKey } from '@/lib/organizerProfiles';

describe('organizerKey', () => {
  it('matches the database: case and punctuation do not count', () => {
    expect(organizerKey('LOOK.Sharp Cafe Porto')).toBe('look sharp cafe porto');
    expect(organizerKey('  Portal - TTRPG & Board Gaming ')).toBe('portal ttrpg board gaming');
    expect(organizerKey('Can Run Club')).toBe(organizerKey('can run club!'));
  });
});
