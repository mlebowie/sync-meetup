import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { applyPreview, imageVersion, previewSummary, previewTags, previewWhen } from '../../api/event-preview';

const event = {
  id: '31018f22-b065-42a4-9129-b5e2ed7e7dd7',
  title: 'Founders Run Club Christmas Run',
  description:
    'Meet at Jardim do Morro at 10:00 for an optional festive 5K, finishing at Glad Café. Not running? Join us at Glad for coffee, hot chocolate and conversation afterwards.',
  image_url: 'https://example.supabase.co/storage/v1/object/public/event-images/frc.jpg',
  starts_at: '2026-12-12T10:00:00Z',
  venue_name: 'Jardim do Morro',
  location: 'Vila Nova de Gaia',
  price_label: 'Free',
};

describe('event link previews', () => {
  it('shows the day and time in Porto', () => {
    expect(previewWhen('2026-12-12T10:00:00Z')).toBe('Sat 12 Dec · 10:00');
    expect(previewWhen('2026-07-04T17:30:00Z')).toBe('Sat 4 Jul · 18:30');
  });

  it('cuts long descriptions at a word', () => {
    const s = previewSummary('word '.repeat(80), 40);
    expect(s.length).toBeLessThanOrEqual(41);
    expect(s.endsWith('…')).toBe(true);
  });

  it("writes the event into index.html's preview tags", () => {
    const index = readFileSync('index.html', 'utf8');
    const html = applyPreview(index, previewTags(event, 'https://www.sync-meetup.app'));
    expect(html).toContain('<title>Founders Run Club Christmas Run · SYNC</title>');
    expect(html).toContain('<meta property="og:title" content="Founders Run Club Christmas Run · SYNC"');
    expect(html).toContain('content="Sat 12 Dec · 10:00 · Jardim do Morro · Free. Meet at Jardim do Morro');
    const picture = `https://www.sync-meetup.app/api/event-image?id=${event.id}&amp;v=${imageVersion(event.image_url)}`;
    expect(html).toContain(`<meta property="og:image" content="${picture}"`);
    expect(html).toContain(`<meta name="twitter:image" content="${picture}"`);
    expect(html).toContain('content="https://www.sync-meetup.app/?event=31018f22-b065-42a4-9129-b5e2ed7e7dd7"');
    expect(html).toContain('og:image:width" content="1200"');
    // The app still loads.
    expect(html).toContain('<div id="root"></div>');
  });

  it('keeps the SYNC image when the event has no photo', () => {
    const index = readFileSync('index.html', 'utf8');
    const html = applyPreview(index, previewTags({ ...event, image_url: null }, 'https://www.sync-meetup.app'));
    expect(html).toContain('content="https://www.sync-meetup.app/og-image.jpg?v=2"');
  });

  it('escapes quotes in titles', () => {
    const index = readFileSync('index.html', 'utf8');
    const html = applyPreview(index, previewTags({ ...event, title: 'The "Big" <Run>' }, 'https://x.app'));
    expect(html).toContain('The &quot;Big&quot; &lt;Run&gt; · SYNC');
  });
});
