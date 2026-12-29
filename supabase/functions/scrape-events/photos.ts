/**
 * Photo links while a listing page is read by the AI.
 *
 * The page is shortened first, and that cuts everything after "?" from its links. For photos that part
 * can hold a signature (Eventbrite) without which the site answers 403. So the AI sees a short link
 * with a number (…/original.2026#3), and the photo it picks gets its full link back afterwards.
 */
export function shortenPhotoLinks(md: string): { markdown: string; fullPhotoUrl: (url?: string) => string | undefined } {
  const byShort = new Map<string, string>();
  const byBase = new Map<string, Set<string>>();

  const markdown = md.replace(/(!\[[^\]]*\]\()(https?:\/\/[^)?\s]+)(\?[^)\s]*)/g, (_all, open: string, base: string, query: string) => {
    const full = (base + query).replace(/&amp;/g, '&');
    const short = `${base}#${byShort.size + 1}`;
    byShort.set(short, full);
    byBase.set(base, (byBase.get(base) ?? new Set()).add(full));
    return open + short;
  });

  const fullPhotoUrl = (url?: string) => {
    if (!url) return undefined;
    const exact = byShort.get(url);
    if (exact) return exact;
    // The number was dropped or changed: only safe when that address had a single photo.
    const candidates = byBase.get(url.split(/[?#]/)[0]);
    if (!candidates) return url;
    return candidates.size === 1 ? [...candidates][0] : undefined;
  };

  return { markdown, fullPhotoUrl };
}
