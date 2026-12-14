/* SYNC service worker: push notifications only.
 *
 * It caches nothing, so every deploy is picked up straight away and nothing can go stale.
 * Payloads come from the send-push edge function (supabase/functions/send-push/payload.ts):
 *   { id, title, body, url, tag }
 */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// Present so browsers treat SYNC as an installable app. Lets every request go to the network.
self.addEventListener('fetch', () => {});

const safePath = (url) => (typeof url === 'string' && /^\/(?!\/)/.test(url) ? url : '/');

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'SYNC', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'SYNC';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      tag: data.tag || undefined,
      renotify: !!data.tag,
      data: { url: safePath(data.url), id: data.id || null },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(safePath(event.notification.data && event.notification.data.url), self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (open) {
        // Reload the open SYNC window at the link (the home page reads ?tag= when it loads).
        // navigate() only works for windows this worker controls; otherwise open a new one.
        try {
          await open.focus();
          const moved = await open.navigate(url);
          if (moved) return moved;
        } catch {
          /* fall through */
        }
      }
      return self.clients.openWindow(url);
    })(),
  );
});

// The browser replaced the subscription (keys rotated): tell the app to save the new one next time.
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((windows) =>
      windows.forEach((w) => w.postMessage({ type: 'sync-push-resubscribe' })),
    ),
  );
});
