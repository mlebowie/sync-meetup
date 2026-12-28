/** A partner's website as a full link; null when it isn't one. "healinghouse.pt" is enough to type. */
export const cleanWebsite = (value: string): string | null => {
  const text = value.trim();
  if (!text || /\s/.test(text)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    if (!/^https?:$/.test(url.protocol) || !/\.[a-z]{2,}$/i.test(url.hostname)) return null;
    return url.pathname === '/' && !url.search && !url.hash ? url.origin : url.href;
  } catch {
    return null;
  }
};

/** An Instagram handle from "@name", "name" or a profile link; null when it isn't one. */
export const cleanHandle = (value: string): string | null => {
  const handle = value
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, '')
    .replace(/^@/, '')
    .replace(/[/?#].*$/, '');
  return /^[a-z0-9._]{1,30}$/i.test(handle) ? handle : null;
};
