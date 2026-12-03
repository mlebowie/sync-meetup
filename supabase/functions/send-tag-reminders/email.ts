// The reminder email's wording. Kept apart from index.ts so it can be tested without Deno.
// Copy rules: UK spelling, sentence case, no exclamation marks, no em dashes, "SYNC" in capitals.

export interface Reminder {
  first_name: string | null;
  event_id: string;
  event_title: string;
  kind: 'first' | 'last';
  closes_at: string;
  unsubscribe_token: string;
}

/** "2 days", "5 hours", "less than an hour" (same steps as the home card). */
export const timeLeft = (closesAt: Date, now: number): string => {
  const hours = (closesAt.getTime() - now) / 3_600_000;
  if (hours < 1) return 'less than an hour';
  if (hours < 24) {
    const h = Math.floor(hours);
    return `${h} ${h === 1 ? 'hour' : 'hours'}`;
  }
  const d = Math.floor(hours / 24);
  return `${d} ${d === 1 ? 'day' : 'days'}`;
};

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function buildReminderEmail(r: Reminder, opts: { appUrl: string; unsubscribeUrl: string; now: number }) {
  const name = (r.first_name ?? '').trim();
  const left = timeLeft(new Date(r.closes_at), opts.now);
  const tagUrl = `${opts.appUrl}/?tag=${encodeURIComponent(r.event_id)}`;

  const subject = r.kind === 'last'
    ? `Last chance to tag people from ${r.event_title}`
    : `Who did you click with at ${r.event_title}?`;

  const lines = r.kind === 'last'
    ? [
        `Tagging for ${r.event_title} closes in ${left}.`,
        "Tag up to 3 people you'd like to see again. If they tag you too, a private chat opens between you.",
      ]
    : [
        `Tag up to 3 people from ${r.event_title} you'd like to see again. If they tag you too, a private chat opens between you.`,
        `Tagging is open for ${left}. Your tags stay private unless they're mutual.`,
      ];

  const greeting = name ? `Hi ${name},` : 'Hi,';
  const footer = 'You get this because you registered for this event on SYNC.';

  const text = [
    greeting,
    '',
    ...lines,
    '',
    `Tag people: ${tagUrl}`,
    '',
    footer,
    `Stop reminder emails: ${opts.unsubscribeUrl}`,
  ].join('\n');

  const html = `<!doctype html><html><body style="margin:0;background:#FCFAF3;font-family:Helvetica,Arial,sans-serif;color:#1F110C">
<div style="max-width:480px;margin:0 auto;padding:32px 24px">
<p style="font-size:16px;line-height:24px;margin:0 0 16px">${escapeHtml(greeting)}</p>
${lines.map(l => `<p style="font-size:16px;line-height:24px;margin:0 0 16px">${escapeHtml(l)}</p>`).join('\n')}
<p style="margin:24px 0"><a href="${escapeHtml(tagUrl)}" style="display:inline-block;background:#C1694F;color:#ffffff;text-decoration:none;font-size:16px;padding:12px 28px;border-radius:999px">Tag people</a></p>
<p style="font-size:12px;line-height:18px;color:#6B5E57;margin:32px 0 0">${escapeHtml(footer)}<br>
<a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:#974B35">Stop reminder emails</a></p>
</div></body></html>`;

  return { subject, text, html };
}
