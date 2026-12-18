import { describe, it, expect } from 'vitest';
import { isInAppBrowser, openInBrowserUrl } from '@/lib/install';

const IG_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.23.83 (iPhone15,2; iOS 18_1; en_GB; en-GB; scale=3.00; 1179x2556; 657829466)';
const IG_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.58 Mobile Safari/537.36 Instagram 357.0.0.25.101 Android';
const FB_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/470.0.0.40.99;FBBV/1]';
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const CHROME_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';

describe('in-app browsers', () => {
  it('spots Instagram and Facebook, not Safari or Chrome', () => {
    expect([IG_IOS, IG_ANDROID, FB_IOS].map(ua => isInAppBrowser(ua))).toEqual([true, true, true]);
    expect([SAFARI, CHROME_ANDROID].map(ua => isInAppBrowser(ua))).toEqual([false, false]);
  });
  it('opens the page in Safari on iPhone and Chrome on Android', () => {
    const href = 'https://www.sync-meetup.app/profile?x=1';
    expect(openInBrowserUrl(href, IG_IOS)).toBe('x-safari-https://www.sync-meetup.app/profile?x=1');
    expect(openInBrowserUrl(href, IG_ANDROID)).toBe(
      `intent://www.sync-meetup.app/profile?x=1#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(href)};end`,
    );
  });
});
