import { describe, it, expect } from 'vitest';
import { organizerKey, organizerPicturePath } from '@/lib/organizerProfiles';

describe('organizerKey', () => {
  it('matches the database: case and punctuation do not count', () => {
    expect(organizerKey('LOOK.Sharp Cafe Porto')).toBe('look sharp cafe porto');
    expect(organizerKey('  Portal - TTRPG & Board Gaming ')).toBe('portal ttrpg board gaming');
    expect(organizerKey('Can Run Club')).toBe(organizerKey('can run club!'));
  });
});

describe('organizerPicturePath', () => {
  const base = 'https://example.supabase.co/storage/v1/object/public/event-images';
  it('finds only pictures uploaded for organisers, never event photos or other links', () => {
    expect(organizerPicturePath(`${base}/organisers/fisga/logo-1.png`)).toBe('organisers/fisga/logo-1.png');
    expect(organizerPicturePath(`${base}/1234/1.jpg`)).toBeNull();
    expect(organizerPicturePath('https://example.com/organisers/a.png')).toBeNull();
    expect(organizerPicturePath(null)).toBeNull();
  });
});
