import { describe, expect, it } from 'vitest';
import { shortenPhotoLinks } from '../../supabase/functions/scrape-events/photos';

const A = 'https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1%2Foriginal.2026';
const NEXT = 'https://www.eventbrite.pt/_next/image';

describe('photo links in the collector', () => {
  it('gives the chosen photo its full link back, signature included', () => {
    const { markdown, fullPhotoUrl } = shortenPhotoLinks(`[![Yoga](${A}?w=512&s=abc)](https://www.eventbrite.pt/e/yoga?aff=x)`);
    expect(markdown).toBe(`[![Yoga](${A}#1)](https://www.eventbrite.pt/e/yoga?aff=x)`);
    expect(fullPhotoUrl(`${A}#1`)).toBe(`${A}?w=512&s=abc`);
    expect(fullPhotoUrl(A)).toBe(`${A}?w=512&s=abc`);
  });

  it('tells photos behind one address apart, and never guesses between them', () => {
    const { fullPhotoUrl } = shortenPhotoLinks(`![a](${NEXT}?url=one&amp;q=75) ![b](${NEXT}?url=two&amp;q=75)`);
    expect(fullPhotoUrl(`${NEXT}#2`)).toBe(`${NEXT}?url=two&q=75`);
    expect(fullPhotoUrl(NEXT)).toBeUndefined();
  });

  it('leaves links without a query, other photos and missing photos alone', () => {
    const md = '![a](https://x.pt/a.jpg "Title") [b](https://x.pt/b?c=1)';
    const { markdown, fullPhotoUrl } = shortenPhotoLinks(md);
    expect(markdown).toBe(md);
    expect(fullPhotoUrl('https://x.pt/a.jpg')).toBe('https://x.pt/a.jpg');
    expect(fullPhotoUrl(undefined)).toBeUndefined();
  });
});
