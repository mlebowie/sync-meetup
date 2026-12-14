// Pure helpers for send-push, kept free of Deno and npm imports so vitest can test them.

export interface PushRow {
  id: string;
  user_id: string;
  title: string;
  body: string;
  url: string;
  event_id: string | null;
  kind: string;
}

/** What the service worker (public/sw.js) receives and shows. */
export interface PushPayload {
  id: string;
  title: string;
  body: string;
  url: string;
  /** Same tag = the newer notification replaces the older one on the phone. */
  tag: string;
}

/** Only in-app paths, so a push can never send someone to another site. */
export const safePath = (url: string | null | undefined): string =>
  typeof url === 'string' && /^\/(?!\/)/.test(url) ? url : '/';

export function buildPayload(row: PushRow): PushPayload {
  return {
    id: row.id,
    title: row.title.slice(0, 140),
    body: row.body.slice(0, 300),
    url: safePath(row.url),
    tag: row.event_id ? `event-${row.event_id}` : `n-${row.id}`,
  };
}

export type SendOutcome = 'sent' | 'gone' | 'retry' | 'drop';

/**
 * What a push service's answer means for us:
 *   201/200/202  sent
 *   404, 410     the subscription is dead: delete it
 *   408/429/5xx  passing problem: try again later
 *   other 4xx    our request was wrong (bad keys, payload too big): don't retry
 */
export function outcomeFor(status: number | null): SendOutcome {
  if (status === null) return 'retry';
  if (status >= 200 && status < 300) return 'sent';
  if (status === 404 || status === 410) return 'gone';
  if (status === 408 || status === 429 || status >= 500) return 'retry';
  return 'drop';
}
