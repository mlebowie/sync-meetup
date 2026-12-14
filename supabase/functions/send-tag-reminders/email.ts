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

export interface ConnectionNote {
  first_name: string | null;
  connection_id: string;
  kind: 'tagged_back' | 'unread';
  other_id: string;
  other_first_name: string | null;
  event_title: string | null;
  unsubscribe_token: string;
}

/**
 * "You and Ana tagged each other" and "Ana sent you a message". Never includes what a message
 * says: chats stay private to the two members.
 */
export function buildConnectionEmail(n: ConnectionNote, opts: { appUrl: string; unsubscribeUrl: string }) {
  const name = (n.first_name ?? '').trim();
  const other = (n.other_first_name ?? '').trim() || 'Someone you met';
  const event = (n.event_title ?? '').trim();
  const chatUrl = `${opts.appUrl}/?messages=1&with=${encodeURIComponent(n.other_id)}${
    event ? `&met=${encodeURIComponent(event)}` : ''
  }`;

  const subject = n.kind === 'tagged_back'
    ? `You and ${other} tagged each other`
    : `${other} sent you a message`;

  const lines = n.kind === 'tagged_back'
    ? [
        event
          ? `You and ${other} both tagged each other after ${event}, so your private chat on SYNC is open.`
          : `You and ${other} both tagged each other, so your private chat on SYNC is open.`,
        'Say hello while it\'s fresh. A quick message now makes it much easier to meet up again.',
      ]
    : [
        `${other} sent you a message on SYNC.`,
        'Only the two of you can see your chat. Open it to read and reply.',
      ];
  const button = n.kind === 'tagged_back' ? `Message ${other}` : 'Read message';

  const greeting = name ? `Hi ${name},` : 'Hi,';
  const footer = 'You get this because you connected with someone you met through SYNC.';

  const text = [
    greeting,
    '',
    ...lines,
    '',
    `${button}: ${chatUrl}`,
    '',
    footer,
    `Stop reminder emails: ${opts.unsubscribeUrl}`,
  ].join('\n');

  const html = `<!doctype html><html><body style="margin:0;background:#FCFAF3;font-family:Helvetica,Arial,sans-serif;color:#1F110C">
<div style="max-width:480px;margin:0 auto;padding:32px 24px">
<p style="font-size:16px;line-height:24px;margin:0 0 16px">${escapeHtml(greeting)}</p>
${lines.map(l => `<p style="font-size:16px;line-height:24px;margin:0 0 16px">${escapeHtml(l)}</p>`).join('\n')}
<p style="margin:24px 0"><a href="${escapeHtml(chatUrl)}" style="display:inline-block;background:#C1694F;color:#ffffff;text-decoration:none;font-size:16px;padding:12px 28px;border-radius:999px">${escapeHtml(button)}</a></p>
<p style="font-size:12px;line-height:18px;color:#6B5E57;margin:32px 0 0">${escapeHtml(footer)}<br>
<a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:#974B35">Stop reminder emails</a></p>
</div></body></html>`;

  return { subject, text, html };
}

export interface WeeklyEvent {
  id: string;
  title: string;
  category: string | null;
  starts_at: string;
  time_label: string | null;
  place: string | null;
  price_label: string | null;
  for_you: boolean;
  /** The card photo (https only); a plain cream tile when there is none. */
  image_url?: string | null;
}

export interface WeeklyDigest {
  first_name: string | null;
  week_start: string;
  unsubscribe_token: string;
  events: WeeklyEvent[];
}

/** "Tue 15 Dec, 19:00" in Porto time. The card's own time label wins when there is one. */
export const weeklyWhen = (e: Pick<WeeklyEvent, 'starts_at' | 'time_label'>): string => {
  const d = new Date(e.starts_at);
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Lisbon', weekday: 'short', day: 'numeric', month: 'short',
  }).format(d).replace(',', '');
  const time = (e.time_label ?? '').trim() || new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(d);
  return `${day}, ${time}`;
};

/** "This week in Porto for you": up to 5 events, in date order, each linking to its card on SYNC. */
export function buildWeeklyEmail(w: WeeklyDigest, opts: { appUrl: string; unsubscribeUrl: string }) {
  const name = (w.first_name ?? '').trim();
  const greeting = name ? `Hi ${name},` : 'Hi,';
  const anyForYou = w.events.some(e => e.for_you);
  const intro = anyForYou
    ? 'Here are a few events in Porto this week, picked from the interests on your profile.'
    : 'Here are a few events in Porto this week that people on SYNC are going to.';
  const allUrl = `${opts.appUrl}/`;
  const link = (e: WeeklyEvent) => `${opts.appUrl}/?event=${encodeURIComponent(e.id)}`;
  const details = (e: WeeklyEvent) =>
    [weeklyWhen(e), (e.place ?? '').trim(), (e.price_label ?? '').trim()].filter(Boolean).join(' · ');

  const subject = 'This week in Porto for you';
  const footer = 'You get this because you asked for emails about SYNC.';

  const text = [
    greeting,
    '',
    intro,
    '',
    ...w.events.flatMap(e => [e.title, details(e), link(e), '']),
    `See everything on this week: ${allUrl}`,
    '',
    footer,
    `Stop weekly emails: ${opts.unsubscribeUrl}`,
  ].join('\n');

  const p = 'font-size:16px;line-height:24px;margin:0 0 16px';
  // A small 16:9 photo beside each event. Fixed width and a clipping box rather than object-fit,
  // which Gmail ignores: wide photos fill the box, taller ones show their top part, none are stretched.
  const photo = (e: WeeklyEvent) => {
    const src = (e.image_url ?? '').trim();
    const img = /^https:\/\//.test(src)
      ? `<img src="${escapeHtml(src)}" width="96" alt="" style="display:block;width:96px;height:auto;border:0">`
      : '';
    return `<a href="${escapeHtml(link(e))}" style="display:block;width:96px;height:54px;overflow:hidden;border-radius:10px;background:#E8DCCB">${img}</a>`;
  };
  const items = w.events.map(e => `<tr>
<td width="96" valign="top" style="padding:14px 14px 14px 0;border-top:1px solid #E8DCCB;width:96px">${photo(e)}</td>
<td valign="top" style="padding:14px 0;border-top:1px solid #E8DCCB">
<a href="${escapeHtml(link(e))}" style="font-size:16px;line-height:22px;color:#1F110C;text-decoration:none;font-weight:bold">${escapeHtml(e.title)}</a>
<div style="font-size:14px;line-height:20px;color:#6B5E57;margin-top:4px">${escapeHtml(details(e))}</div>
</td></tr>`).join('\n');

  const html = `<!doctype html><html><body style="margin:0;background:#FCFAF3;font-family:Helvetica,Arial,sans-serif;color:#1F110C">
<div style="max-width:480px;margin:0 auto;padding:32px 24px">
<p style="${p}">${escapeHtml(greeting)}</p>
<p style="${p}">${escapeHtml(intro)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border-bottom:1px solid #E8DCCB">
${items}
</table>
<p style="margin:28px 0"><a href="${escapeHtml(allUrl)}" style="display:inline-block;background:#586964;color:#FFF5E8;text-decoration:none;font-size:16px;padding:12px 28px;border-radius:999px">See everything on this week</a></p>
<p style="font-size:12px;line-height:18px;color:#6B5E57;margin:32px 0 0">${escapeHtml(footer)}<br>
<a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:#974B35">Stop weekly emails</a></p>
</div></body></html>`;

  return { subject, text, html };
}
