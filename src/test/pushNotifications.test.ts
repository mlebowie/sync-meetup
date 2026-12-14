import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { buildPayload, outcomeFor, safePath } from '../../supabase/functions/send-push/payload';
import { isAppleMobile, pushStateFor, urlBase64ToUint8Array, pushPromptSnoozed, snoozePushPrompt } from '@/lib/push';
import { bellItemsFromInbox, mergeNotifications, toNotification, type DbNotification } from '@/lib/notificationsDb';
import { notifyWindow, reviewMessage } from '@/lib/checkin';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Version/18.2 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36';
const IPAD_AS_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.2 Safari/605.1.15';

const env = (patch: Partial<Parameters<typeof pushStateFor>[0]> = {}) => ({
  userAgent: ANDROID,
  maxTouchPoints: 5,
  standalone: false,
  hasServiceWorker: true,
  hasPushManager: true,
  hasNotification: true,
  permission: 'default' as NotificationPermission,
  vapidKey: 'BExampleKey',
  ...patch,
});

describe('send-push payload', () => {
  it('keeps links inside SYNC', () => {
    expect(safePath('/?tag=abc')).toBe('/?tag=abc');
    expect(safePath('//evil.com')).toBe('/');
    expect(safePath('https://evil.com')).toBe('/');
    expect(safePath(null)).toBe('/');
  });

  it('groups pushes for the same event under one tag', () => {
    const p = buildPayload({ id: 'n1', user_id: 'u', title: 'How was FRC?', body: 'Rate it', url: '/?tag=e1', event_id: 'e1', kind: 'review_and_tag' });
    expect(p).toEqual({ id: 'n1', title: 'How was FRC?', body: 'Rate it', url: '/?tag=e1', tag: 'event-e1' });
    expect(buildPayload({ id: 'n2', user_id: 'u', title: 't', body: '', url: '/', event_id: null, kind: 'host_message' }).tag).toBe('n-n2');
  });

  it('reads push service answers', () => {
    expect(outcomeFor(201)).toBe('sent');
    expect(outcomeFor(410)).toBe('gone');
    expect(outcomeFor(404)).toBe('gone');
    expect(outcomeFor(429)).toBe('retry');
    expect(outcomeFor(503)).toBe('retry');
    expect(outcomeFor(null)).toBe('retry');
    expect(outcomeFor(400)).toBe('drop');
    expect(outcomeFor(413)).toBe('drop');
  });
});

describe('push on this device', () => {
  it('asks on Android and desktop browsers', () => {
    expect(pushStateFor(env())).toBe('ask');
    expect(pushStateFor(env({ permission: 'granted' }))).toBe('granted');
    expect(pushStateFor(env({ permission: 'denied' }))).toBe('denied');
  });

  it('needs Add to Home Screen on iPhone and iPad in a browser tab', () => {
    expect(pushStateFor(env({ userAgent: IPHONE }))).toBe('ios-needs-install');
    expect(pushStateFor(env({ userAgent: IPAD_AS_MAC, maxTouchPoints: 5 }))).toBe('ios-needs-install');
    expect(pushStateFor(env({ userAgent: IPHONE, standalone: true }))).toBe('ask');
  });

  it('treats a Mac with no touch screen as desktop', () => {
    expect(isAppleMobile({ userAgent: IPAD_AS_MAC, maxTouchPoints: 0 })).toBe(false);
  });

  it('does nothing until the VAPID key is set, or without browser support', () => {
    expect(pushStateFor(env({ vapidKey: '' }))).toBe('unsupported');
    expect(pushStateFor(env({ hasPushManager: false }))).toBe('unsupported');
  });

  it('decodes the public key', () => {
    expect([...urlBase64ToUint8Array('AQID_-8')]).toEqual([1, 2, 3, 255, 239]);
  });

  it('remembers "Not now" for two weeks', () => {
    const now = Date.UTC(2026, 11, 14);
    window.localStorage.clear();
    expect(pushPromptSnoozed(now)).toBe(false);
    snoozePushPrompt(now);
    expect(pushPromptSnoozed(now + 13 * 86_400_000)).toBe(true);
    expect(pushPromptSnoozed(now + 15 * 86_400_000)).toBe(false);
  });
});

const n = (patch: Partial<DbNotification>): DbNotification => ({
  id: 'n1',
  kind: 'review_and_tag',
  title: 'How was FRC Christmas Run?',
  body: 'Rate the event',
  url: '/?tag=e1',
  eventId: 'e1',
  readAt: null,
  createdAt: new Date('2026-12-12T13:00:00Z'),
  ...patch,
});

describe('bell', () => {
  it('maps rows from the database', () => {
    const row = toNotification({ id: 'x', kind: 'weird', title: 't', body: 'b', url: '/', event_id: null, read_at: null, created_at: '2026-12-12T13:00:00Z' });
    expect(row.kind).toBe('host_message');
    expect(row.createdAt.toISOString()).toBe('2026-12-12T13:00:00.000Z');
  });

  it('keeps one copy of each row, newest first', () => {
    const a = n({ id: 'a', createdAt: new Date('2026-12-12T10:00:00Z') });
    const b = n({ id: 'b', createdAt: new Date('2026-12-12T12:00:00Z') });
    const merged = mergeNotifications([a], [b, { ...a, readAt: new Date() }]);
    expect(merged.map(x => x.id)).toEqual(['b', 'a']);
    expect(merged[1].readAt).not.toBeNull();
  });

  it('shows unread rows, and drops a tag reminder once you have tagged from that event', () => {
    const items = [
      n({ id: 'host', kind: 'review_and_tag', eventId: 'e1' }),
      n({ id: 'remind', kind: 'tag_reminder', eventId: 'e1' }),
      n({ id: 'remind2', kind: 'tag_reminder', eventId: 'e2' }),
      n({ id: 'read', readAt: new Date() }),
      n({ id: 'msg', kind: 'host_message', eventId: null, url: '/calendar' }),
    ];
    const bell = bellItemsFromInbox(items, ['e1']);
    expect(bell.map(x => x.dbId)).toEqual(['host', 'remind2', 'msg']);
    expect(bell.find(x => x.dbId === 'msg')?.type).toBe('message');
    expect(bell.find(x => x.dbId === 'host')?.type).toBe('reflect');
  });
});

describe('host: notify everyone who checked in', () => {
  const ev = { startsAt: new Date('2026-12-12T10:00:00Z'), endsAt: new Date('2026-12-12T13:00:00Z') };

  it('opens when the event ends and closes before tagging does', () => {
    expect(notifyWindow(ev, new Date('2026-12-12T12:59:00Z'))).toMatchObject({ open: false, tooEarly: true });
    expect(notifyWindow(ev, new Date('2026-12-12T13:00:00Z')).open).toBe(true);
    expect(notifyWindow(ev, new Date('2026-12-15T11:59:00Z')).open).toBe(true);
    expect(notifyWindow(ev, new Date('2026-12-15T12:00:00Z'))).toMatchObject({ open: false, tooEarly: false });
  });

  it('uses 3 hours after the start when there is no end time', () => {
    expect(notifyWindow({ startsAt: ev.startsAt, endsAt: null }).from.toISOString()).toBe('2026-12-12T13:00:00.000Z');
  });

  it('previews the same words the database sends', () => {
    expect(reviewMessage('FRC Christmas Run').title).toBe('How was FRC Christmas Run?');
    expect(reviewMessage('x'.repeat(200)).title.length).toBe(140);
  });
});

describe('service worker', () => {
  type Handler = (e: Record<string, unknown>) => void;
  const load = () => {
    const handlers: Record<string, Handler> = {};
    const shown: { title: string; options: Record<string, unknown> }[] = [];
    const opened: string[] = [];
    const fakeSelf = {
      location: { origin: 'https://www.sync-meetup.app' },
      addEventListener: (type: string, h: Handler) => (handlers[type] = h),
      skipWaiting: () => undefined,
      registration: { showNotification: async (title: string, options: Record<string, unknown>) => void shown.push({ title, options }) },
      clients: {
        claim: async () => undefined,
        matchAll: async () => [],
        openWindow: async (url: string) => void opened.push(url),
      },
    };
    const code = readFileSync(path.resolve(__dirname, '../../public/sw.js'), 'utf8');
    new Function('self', code)(fakeSelf);
    return { handlers, shown, opened };
  };
  const run = async (h: Handler, e: Record<string, unknown>) => {
    let p: Promise<unknown> = Promise.resolve();
    h({ ...e, waitUntil: (x: Promise<unknown>) => (p = x) });
    await p;
  };

  it('shows the push and opens its link inside SYNC', async () => {
    const sw = load();
    await run(sw.handlers.push, { data: { json: () => ({ id: 'n1', title: 'How was FRC?', body: 'Rate it', url: '/?tag=e1', tag: 'event-e1' }) } });
    expect(sw.shown[0].title).toBe('How was FRC?');
    expect(sw.shown[0].options).toMatchObject({ body: 'Rate it', tag: 'event-e1', data: { url: '/?tag=e1' } });

    await run(sw.handlers.notificationclick, { notification: { close: () => undefined, data: { url: '/?tag=e1' } } });
    await run(sw.handlers.notificationclick, { notification: { close: () => undefined, data: { url: 'https://evil.com' } } });
    expect(sw.opened).toEqual(['https://www.sync-meetup.app/?tag=e1', 'https://www.sync-meetup.app/']);
  });
});
