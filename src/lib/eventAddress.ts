/**
 * Puts an event's link (/?event=<id>) in the address bar and in the page's canonical link, which Safari
 * shares instead of the address. Returns a function that puts the page's own address back.
 * Uses the History API directly: the router doesn't see it, so the page underneath stays as it is.
 */
export function showEventAddress(eventId: string): () => void {
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  const eventPath = `/?event=${encodeURIComponent(eventId)}`;

  const here = new URL(window.location.href);
  here.searchParams.delete('event'); // opened from a shared link: closing leaves the home page
  const pagePath = `${here.pathname}${here.search}${here.hash}`;
  const site = canonical ? new URL(canonical.href).origin : window.location.origin;

  const set = (path: string, canonicalPath: string) => {
    window.history.replaceState(window.history.state, '', path);
    if (canonical) canonical.href = `${site}${canonicalPath}`;
  };
  set(eventPath, eventPath);

  return () => {
    const stillHere = `${window.location.pathname}${window.location.search}` === eventPath;
    if (stillHere) set(pagePath, '/');
    else if (canonical) canonical.href = `${site}/`; // a link in the details already moved on
  };
}
