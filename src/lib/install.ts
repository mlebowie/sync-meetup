// "Install SYNC": keeps Chrome's install prompt so a button can open it later, and knows when
// SYNC already runs as an installed app. Started from main.tsx, because Chrome offers the
// prompt (beforeinstallprompt) once, early in the page load.

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallWay =
  | 'prompt' // Chrome, Edge, Android: open the browser's own install prompt
  | 'ios' // iPhone or iPad: show the Share, then Add to Home Screen steps
  | 'in-app' // inside Instagram, Facebook, TikTok or another app's browser: open SYNC in Safari or Chrome first
  | 'installed' // already running as the installed app
  | 'none'; // this browser can't install SYNC

let deferred: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(l => l());

const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true);

export const isIos = () =>
  typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

/** Instagram, Facebook, Messenger, TikTok, LinkedIn, Snapchat, Line and similar apps' own browsers. */
export const IN_APP_UA = /Instagram|FBAN|FBAV|FB_IAB|FBIOS|Messenger|musical_ly|TikTok|BytedanceWebview|LinkedInApp|Snapchat|\bLine\//i;
export const isInAppBrowser = (ua = typeof navigator !== 'undefined' ? navigator.userAgent : '') => IN_APP_UA.test(ua);

/**
 * A link that opens this page in the phone's own browser: Chrome on Android (an intent link),
 * Safari on iPhone (iOS 17 and later). Null where there is no such link.
 */
export const openInBrowserUrl = (href: string, ua = navigator.userAgent): string | null => {
  const url = new URL(href);
  if (/Android/i.test(ua)) {
    return `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(href)};end`;
  }
  if (/iPad|iPhone|iPod/.test(ua)) return `x-safari-${href}`;
  return null;
};

export function captureInstallPrompt() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault(); // keep it for the Install SYNC button
    deferred = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferred = null;
    notify();
  });
}

export function installWay(): InstallWay {
  if (installed || isStandalone()) return 'installed';
  if (isInAppBrowser()) return 'in-app';
  if (deferred) return 'prompt';
  if (isIos()) return 'ios';
  return 'none';
}

export function subscribeInstall(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Opens Chrome's install prompt. True when the member installed SYNC. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  deferred = null; // each prompt can only be shown once
  await e.prompt();
  const { outcome } = await e.userChoice;
  if (outcome === 'accepted') installed = true;
  notify();
  return outcome === 'accepted';
}
