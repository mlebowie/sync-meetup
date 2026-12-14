import { supabase } from '@/integrations/supabase/client';

/**
 * Web push on this device (public/sw.js + migration 20261214180000_notifications_and_push).
 *
 * iPhone and iPad only allow push for SYNC once it's added to the Home Screen and opened from
 * there; Android and desktop browsers can ask from a normal tab. The browser asks only after a tap,
 * so enablePush() must be called from a click.
 */

export const VAPID_PUBLIC_KEY: string = import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '';

export type PushState =
  /** No push here (old browser, or VITE_VAPID_PUBLIC_KEY not set yet). */
  | 'unsupported'
  /** iPhone/iPad in a browser tab: needs Add to Home Screen first. */
  | 'ios-needs-install'
  | 'denied'
  /** Allowed and saved for this member. */
  | 'on'
  /** Not asked yet. */
  | 'ask';

interface Env {
  userAgent: string;
  maxTouchPoints: number;
  standalone: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
  permission: NotificationPermission | null;
  vapidKey: string;
}

const readEnv = (): Env => {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const win = typeof window !== 'undefined' ? window : undefined;
  return {
    userAgent: nav?.userAgent ?? '',
    maxTouchPoints: nav?.maxTouchPoints ?? 0,
    standalone:
      !!(nav as Navigator & { standalone?: boolean } | undefined)?.standalone ||
      !!win?.matchMedia?.('(display-mode: standalone)').matches,
    hasServiceWorker: !!nav && 'serviceWorker' in nav,
    hasPushManager: !!win && 'PushManager' in win,
    hasNotification: !!win && 'Notification' in win,
    permission: win && 'Notification' in win ? Notification.permission : null,
    vapidKey: VAPID_PUBLIC_KEY,
  };
};

/** iPhone, iPad, or an iPad that reports itself as a Mac. */
export const isAppleMobile = (env: Pick<Env, 'userAgent' | 'maxTouchPoints'>): boolean =>
  /iPhone|iPad|iPod/.test(env.userAgent) || (/Macintosh/.test(env.userAgent) && env.maxTouchPoints > 1);

/** What this device can do right now, before checking for a saved subscription. */
export function pushStateFor(env: Env): Exclude<PushState, 'on'> | 'granted' {
  if (!env.vapidKey) return 'unsupported';
  if (isAppleMobile(env) && !env.standalone) return 'ios-needs-install';
  if (!env.hasServiceWorker || !env.hasPushManager || !env.hasNotification) return 'unsupported';
  if (env.permission === 'denied') return 'denied';
  if (env.permission === 'granted') return 'granted';
  return 'ask';
}

/** The public key in the form pushManager.subscribe() wants. */
export function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

let registration: Promise<ServiceWorkerRegistration | null> | null = null;

/** Registers /sw.js once (production builds only, so local dev isn't affected). */
export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (registration) return registration;
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    registration = Promise.resolve(null);
    return registration;
  }
  registration = navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => null);
  return registration;
}

async function saveSubscription(sub: PushSubscription): Promise<string | null> {
  const json = sub.toJSON();
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: sub.endpoint,
    p_p256dh: json.keys?.p256dh ?? '',
    p_auth: json.keys?.auth ?? '',
    p_user_agent: navigator.userAgent.slice(0, 300),
  });
  return error ? error.message : null;
}

/** Current state, including whether this device is already saved. */
export async function getPushState(): Promise<PushState> {
  const base = pushStateFor(readEnv());
  if (base !== 'granted') return base;
  const reg = await registerServiceWorker();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? 'on' : 'ask';
}

/** Ask (from a tap), subscribe and save for the signed-in member. Returns the new state. */
export async function enablePush(): Promise<{ state: PushState; error: string | null }> {
  const base = pushStateFor(readEnv());
  if (base === 'unsupported' || base === 'ios-needs-install' || base === 'denied') return { state: base, error: null };
  const permission = base === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') return { state: permission === 'denied' ? 'denied' : 'ask', error: null };
  const reg = await registerServiceWorker();
  if (!reg) return { state: 'unsupported', error: null };
  try {
    await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      }));
    const error = await saveSubscription(sub);
    return { state: error ? 'ask' : 'on', error };
  } catch (e) {
    return { state: 'ask', error: e instanceof Error ? e.message : 'Could not turn on notifications' };
  }
}

/** Turn off on this device. */
export async function disablePush(): Promise<void> {
  const reg = await registerServiceWorker();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await supabase.rpc('delete_push_subscription', { p_endpoint: sub.endpoint });
  await sub.unsubscribe().catch(() => undefined);
}

/**
 * On sign-in: if this device already allows push, make sure it's saved for whoever is signed in now
 * (keys can rotate, and a shared device may have belonged to someone else).
 */
export async function resyncPush(): Promise<void> {
  if (pushStateFor(readEnv()) !== 'granted') return;
  const reg = await registerServiceWorker();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await saveSubscription(sub);
    return;
  }
  // Permission given but the subscription is gone (pushsubscriptionchange): subscribe again.
  await enablePush();
}

// ── "Not now" ───────────────────────────────────────────────────────────────

const SNOOZE_KEY = 'sync.pushPromptSnoozedUntil';
const SNOOZE_DAYS = 14;

export const pushPromptSnoozed = (now = Date.now()): boolean => {
  try {
    return Number(window.localStorage.getItem(SNOOZE_KEY) ?? 0) > now;
  } catch {
    return false;
  }
};

export const snoozePushPrompt = (now = Date.now()): void => {
  try {
    window.localStorage.setItem(SNOOZE_KEY, String(now + SNOOZE_DAYS * 86_400_000));
  } catch {
    /* storage blocked */
  }
};
