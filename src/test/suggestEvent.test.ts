import { describe, expect, it } from 'vitest';
import { normaliseEventLink } from '@/components/SuggestEventSection';

describe('normaliseEventLink', () => {
  it('keeps a full link', () => {
    expect(normaliseEventLink(' https://www.meetup.com/porto-hikers/events/123/ ')).toBe('https://www.meetup.com/porto-hikers/events/123/');
  });

  it('adds https when someone pastes a link without it', () => {
    expect(normaliseEventLink('lu.ma/porto-night')).toBe('https://lu.ma/porto-night');
  });

  it('rejects text that is not a link', () => {
    expect(normaliseEventLink('a salsa night on Friday')).toBeNull();
    expect(normaliseEventLink('salsa')).toBeNull();
    expect(normaliseEventLink('')).toBeNull();
  });

  it('never stores other kinds of links', () => {
    expect(normaliseEventLink('javascript:alert(1)')).toBeNull();
  });
});
