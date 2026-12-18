import { supabase } from '@/integrations/supabase/client';
import { isInAppBrowser } from '@/lib/install';

/** SYNC's public VAPID key (the private half is a Supabase secret of send-tag-reminders). */
export const VAPID_PUBLIC_KEY = 'BMU8y1VUghD5u-_WLMmp7jerqmusFeMJmfBMnfTwrUtFQBk19tXcStnAYjGeZJIajnYo5xmvIAt17LiJTUQ4zw0';

export type PushState =
  | 'on' // this device gets SYNC notifications
  | 'off' // supported, not turned on
  | 'blocked' // the member said no in the browser; only browser settings can undo it
  | 'add-to-home-screen' // iPhone or iPad in Safari: push works only from the Home Screen app
  | 'in-app' // inside Instagram's (or another app's) browser: open SYNC in Safari or Chrome first
  | 'unsupported';

const isIos = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** VAPID key as the bytes PushManager.subscribe wants. */
export const keyBytes = (base64url: string) => {
  const b64 = base64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (base64url.length % 4)) % 4);
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
};

export async function pushState(): Promise<PushState> {
  if (isInAppBrowser()) return 'in-app';
  if (!pushSupported()) return isIos() && !isStandalone() ? 'add-to-home-screen' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

/** Asks for permission (must run from a tap), subscribes this device and saves it to the account. */
export async function turnOnPush(): Promise<PushState> {
  if (!pushSupported()) return pushState();
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
  const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) }));
  const json = sub.toJSON();
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: sub.endpoint,
    p_p256dh: json.keys?.p256dh ?? '',
    p_auth: json.keys?.auth ?? '',
    p_user_agent: navigator.userAgent,
  });
  if (error) {
    await sub.unsubscribe().catch(() => undefined);
    throw new Error(error.message);
  }
  return 'on';
}

/** Stops notifications on this device and forgets it. */
export async function turnOffPush(): Promise<PushState> {
  const reg = pushSupported() ? await navigator.serviceWorker.getRegistration('/') : undefined;
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    await sub.unsubscribe().catch(() => undefined);
  }
  return 'off';
}
