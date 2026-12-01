import { beforeEach, describe, expect, it } from 'vitest';
import { captureSignupRef, cleanRef, getSignupRef, SIGNUP_REF_KEY, SIGNUP_REF_TTL_MS } from '@/lib/signupRef';

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
};

describe('signup ref', () => {
  let store: ReturnType<typeof memory>;
  const t0 = Date.UTC(2026, 11, 1);
  beforeEach(() => {
    store = memory();
  });

  it('keeps ?ref= from the address', () => {
    captureSignupRef('?ref=socialhub', store, t0);
    expect(getSignupRef(store, t0)).toBe('socialhub');
    expect(JSON.parse(store.getItem(SIGNUP_REF_KEY)!)).toEqual({ value: 'socialhub', savedAt: t0 });
  });

  it('keeps the first ref, not later ones', () => {
    captureSignupRef('?ref=socialhub', store, t0);
    captureSignupRef('?ref=instagram', store, t0 + 1000);
    expect(getSignupRef(store, t0 + 2000)).toBe('socialhub');
  });

  it('forgets it after 30 days, then a new one can be kept', () => {
    captureSignupRef('?ref=socialhub', store, t0);
    const later = t0 + SIGNUP_REF_TTL_MS + 1;
    expect(getSignupRef(store, later)).toBeNull();
    expect(store.getItem(SIGNUP_REF_KEY)).toBeNull();
    captureSignupRef('?ref=instagram', store, later);
    expect(getSignupRef(store, later)).toBe('instagram');
  });

  it('ignores pages without a ref and odd values', () => {
    captureSignupRef('?event=123', store, t0);
    captureSignupRef('?ref=<script>', store, t0);
    captureSignupRef('?ref=', store, t0);
    expect(getSignupRef(store, t0)).toBeNull();
    expect(cleanRef('insta_story-1.2')).toBe('insta_story-1.2');
    expect(cleanRef('x'.repeat(101))).toBeNull();
  });

  it('recovers from a damaged stored value', () => {
    store.setItem(SIGNUP_REF_KEY, 'not json');
    expect(getSignupRef(store, t0)).toBeNull();
    captureSignupRef('?ref=socialhub', store, t0);
    expect(getSignupRef(store, t0)).toBe('socialhub');
  });
});
