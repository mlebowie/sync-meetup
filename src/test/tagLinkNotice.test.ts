import { describe, expect, it } from 'vitest';
import { tagLinkNotice } from '@/lib/tagLinkNotice';

const row = { title: 'Christmas Run', starts_at: '2026-12-12T09:00:00Z', ends_at: '2026-12-12T11:00:00Z' };
const h = 3600_000;
const end = new Date(row.ends_at).getTime();

describe('tagLinkNotice', () => {
  it('explains a missing event', () => {
    expect(tagLinkNotice(null).title).toMatch(/isn't active/);
  });

  it('says tagging opens after the event', () => {
    expect(tagLinkNotice(row, end - h).title).toBe('Tagging for Christmas Run opens after the event');
  });

  it('says tagging has closed after 72 hours', () => {
    const n = tagLinkNotice(row, end + 73 * h);
    expect(n.title).toBe('Tagging for Christmas Run has closed');
    expect(n.description).toMatch(/15 Dec/);
  });

  it('inside the window, tells non-attendees the link is for people who checked in', () => {
    expect(tagLinkNotice(row, end + 2 * h).title).toBe('This link is for people who checked in at Christmas Run');
  });

  it('uses start + 3 hours when the event has no end time', () => {
    const noEnd = { ...row, ends_at: null };
    const start = new Date(row.starts_at).getTime();
    expect(tagLinkNotice(noEnd, start + 2 * h).title).toMatch(/opens after/);
    expect(tagLinkNotice(noEnd, start + 4 * h).title).toMatch(/checked in/);
  });
});
