// The reminder email's wording. Kept apart from index.ts so it can be tested without Deno.
// Copy rules: UK spelling, sentence case, no exclamation marks, no em dashes, "SYNC" in capitals.
import { conversationPrompts } from '../_shared/conversationPrompts.ts';

export interface Reminder {
  first_name: string | null;
  event_id: string;
  event_title: string;
  kind: 'first' | 'last';
  closes_at: string;
  unsubscribe_token: string;
  /** Whether this member confirmed they went. Only then are the others named. */
  confirmed?: boolean;
  /** How many other members confirmed they went. */
  checked_in?: number;
  /** The others who confirmed (empty unless `confirmed`). */
  attendees?: { first_name: string; photo: string | null }[];
}

/** Most people named in a reminder; the rest are counted. */
export const MAX_NAMED = 12;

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

/** Photos and first names of the people who checked in, as an email-safe table. */
const whoHtml = (people: { first_name: string; photo: string | null }[], more: number) => {
  const face = (p: { first_name: string; photo: string | null }) =>
    p.photo
      ? `<img src="${escapeHtml(p.photo)}" width="40" height="40" alt="" style="display:block;width:40px;height:40px;border-radius:20px;object-fit:cover;margin:0 auto">`
      : `<div style="width:40px;height:40px;border-radius:20px;background:#EBD3D3;color:#701C30;font-size:16px;line-height:40px;text-align:center;margin:0 auto">${escapeHtml(p.first_name.charAt(0).toUpperCase())}</div>`;
  const cells = people.map(p =>
    `<td style="padding:0 8px 12px 0;vertical-align:top;width:64px;text-align:center">${face(p)}<div style="font-size:13px;line-height:18px;color:#1F110C;margin-top:4px;max-width:64px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(p.first_name)}</div></td>`);
  const rows: string[] = [];
  for (let i = 0; i < cells.length; i += 6) rows.push(`<tr>${cells.slice(i, i + 6).join('')}</tr>`);
  return `<p style="font-size:14px;line-height:20px;font-weight:bold;color:#586964;margin:8px 0 12px">Who was there</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 8px">${rows.join('')}</table>
${more > 0 ? `<p style="font-size:14px;line-height:20px;color:#6B5E57;margin:0 0 16px">and ${more} more</p>` : ''}`;
};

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

  // Who was there: named for members who confirmed they went, counted for everyone else.
  const people = r.confirmed ? (r.attendees ?? []) : [];
  const named = people.slice(0, MAX_NAMED);
  const more = people.length - named.length;
  const count = r.checked_in ?? people.length;
  const whoHeading = people.length > 0 ? 'Who was there' : '';
  const whoNames = named.map(p => p.first_name).join(', ') + (more > 0 ? ` and ${more} more` : '');
  const whoLine = people.length > 0
    ? ''
    : count > 0
      ? `${count} ${count === 1 ? 'person' : 'people'} checked in. Confirm you went in SYNC to see who was there and tag them.`
      : '';

  const text = [
    greeting,
    '',
    ...lines,
    '',
    ...(whoHeading ? [`${whoHeading}: ${whoNames}`, ''] : []),
    ...(whoLine ? [whoLine, ''] : []),
    `Tag people: ${tagUrl}`,
    '',
    footer,
    `Stop reminder emails: ${opts.unsubscribeUrl}`,
  ].join('\n');

  const html = `<!doctype html><html><body style="margin:0;background:#FCFAF3;font-family:Helvetica,Arial,sans-serif;color:#1F110C">
<div style="max-width:480px;margin:0 auto;padding:32px 24px">
<p style="font-size:16px;line-height:24px;margin:0 0 16px">${escapeHtml(greeting)}</p>
${lines.map(l => `<p style="font-size:16px;line-height:24px;margin:0 0 16px">${escapeHtml(l)}</p>`).join('\n')}
${whoHeading ? whoHtml(named, more) : ''}
${whoLine ? `<p style="font-size:16px;line-height:24px;margin:0 0 16px">${escapeHtml(whoLine)}</p>` : ''}
<p style="margin:24px 0"><a href="${escapeHtml(tagUrl)}" style="display:inline-block;background:#701C30;color:#FFF5E8;text-decoration:none;font-size:16px;padding:12px 28px;border-radius:999px">Tag people</a></p>
<p style="font-size:12px;line-height:18px;color:#6B5E57;margin:32px 0 0">${escapeHtml(footer)}<br>
<a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:#701C30">Stop reminder emails</a></p>
</div></body></html>`;

  return { subject, text, html };
}

export interface ConnectionNote {
  first_name: string | null;
  connection_id: string;
  kind: 'tagged_back' | 'unread' | 'quiet' | 'no_reply';
  other_id: string;
  other_first_name: string | null;
  event_title: string | null;
  event_category?: string | null;
  unsubscribe_token: string;
  /** "no_reply" only: both have written, so the conversation is under way and has gone quiet. */
  both_wrote?: boolean | null;
  /** An event in the next 7 days to suggest going to together. */
  plan_event_title?: string | null;
  plan_event_at?: string | null;
  /** Another one, from the interests they share. The email never says which interest. */
  shared_event_title?: string | null;
  shared_event_at?: string | null;
}

/** "Want to go to Sunset Hike together? It's on Sunday 6 Dec." Always the date: emails get read late. */
const planEventInvite = (title: string, at: string) => {
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Lisbon', weekday: 'long', day: 'numeric', month: 'short',
  }).format(new Date(at)).replace(',', '');
  return `Want to go to ${title.trim().replace(/[\s!.?:]+$/, '')} together? It's on ${day}.`;
};

/**
 * "You and Ana tagged each other", "Ana sent you a message", and two with the first chat's
 * conversation ideas: "Still time to say hello to Ana" when neither has written after two days,
 * and "Ana is waiting for your reply" after 5 days without an answer (with plans for this week
 * instead of first hellos once both have written). Never includes what a
 * message says: chats stay private to the two members.
 */
export function buildConnectionEmail(n: ConnectionNote, opts: { appUrl: string; unsubscribeUrl: string }) {
  const name = (n.first_name ?? '').trim();
  const otherName = (n.other_first_name ?? '').trim();
  const other = otherName || 'Someone you met';
  const event = (n.event_title ?? '').trim();
  const chatUrl = `${opts.appUrl}/?messages=1&with=${encodeURIComponent(n.other_id)}${
    event ? `&met=${encodeURIComponent(event)}` : ''
  }`;

  let subject: string;
  let lines: string[];
  let ideas: string[] = [];
  let button: string;
  if (n.kind === 'tagged_back') {
    subject = `You and ${other} tagged each other`;
    lines = [
      event
        ? `You and ${other} both tagged each other after ${event}, so your private chat on SYNC is open.`
        : `You and ${other} both tagged each other, so your private chat on SYNC is open.`,
      'Say hello while it\'s fresh. A quick message now makes it much easier to meet up again.',
    ];
    button = `Message ${other}`;
  } else if (n.kind === 'quiet') {
    const who = otherName || 'them';
    subject = otherName ? `Still time to say hello to ${otherName}` : 'Still time to say hello';
    lines = [
      event
        ? `You and ${who} tagged each other after ${event}, but neither of you has written yet.`
        : `You and ${who} tagged each other, but neither of you has written yet.`,
      'Not sure what to say? Here are a few ideas to start with:',
    ];
    // The same ideas the chat shows: a hello, a question, and a plan.
    const p = conversationPrompts({ firstName: otherName || 'there', eventTitle: event, category: n.event_category });
    ideas = [...p.hello, p.plan];
    button = otherName ? `Message ${otherName}` : 'Open your chat';
  } else if (n.kind === 'no_reply') {
    const who = otherName || 'Someone you met';
    subject = otherName ? `${otherName} is waiting for your reply` : 'Someone you met is waiting for your reply';
    const p = conversationPrompts({ firstName: otherName || 'there', eventTitle: event, category: n.event_category });
    lines = [
      `${who} sent you a message on SYNC a few days ago and hasn't heard back yet.`,
      n.both_wrote
        ? 'You\'ve already got talking, so why not make a plan this week? You could suggest:'
        : 'A short reply keeps things going. If you\'re not sure what to say, try one of these:',
    ];
    ideas = n.both_wrote
      ? [
          p.plan,
          ...(n.plan_event_title && n.plan_event_at ? [planEventInvite(n.plan_event_title, n.plan_event_at)] : []),
          ...(n.shared_event_title && n.shared_event_at ? [planEventInvite(n.shared_event_title, n.shared_event_at)] : []),
        ]
      : [...p.hello, p.plan];
    button = otherName ? `Reply to ${otherName}` : 'Reply';
  } else {
    subject = `${other} sent you a message`;
    lines = [
      `${other} sent you a message on SYNC.`,
      'Only the two of you can see your chat. Open it to read and reply.',
    ];
    button = 'Read message';
  }

  const greeting = name ? `Hi ${name},` : 'Hi,';
  const footer = 'You get this because you connected with someone you met through SYNC.';

  const text = [
    greeting,
    '',
    ...lines,
    ...(ideas.length ? ['', ...ideas.map(i => `- ${i}`)] : []),
    '',
    `${button}: ${chatUrl}`,
    '',
    footer,
    `Stop reminder emails: ${opts.unsubscribeUrl}`,
  ].join('\n');

  const ideasHtml = ideas.length
    ? `<div style="margin:0 0 16px">${ideas
        .map(i => `<p style="font-size:15px;line-height:22px;margin:0 0 8px;padding:10px 16px;background:#ffffff;border:1px solid #E2D5D1;border-radius:16px">${escapeHtml(i)}</p>`)
        .join('\n')}</div>`
    : '';

  const html = `<!doctype html><html><body style="margin:0;background:#FCFAF3;font-family:Helvetica,Arial,sans-serif;color:#1F110C">
<div style="max-width:480px;margin:0 auto;padding:32px 24px">
<p style="font-size:16px;line-height:24px;margin:0 0 16px">${escapeHtml(greeting)}</p>
${lines.map(l => `<p style="font-size:16px;line-height:24px;margin:0 0 16px">${escapeHtml(l)}</p>`).join('\n')}
${ideasHtml}
<p style="margin:24px 0"><a href="${escapeHtml(chatUrl)}" style="display:inline-block;background:#701C30;color:#FFF5E8;text-decoration:none;font-size:16px;padding:12px 28px;border-radius:999px">${escapeHtml(button)}</a></p>
<p style="font-size:12px;line-height:18px;color:#6B5E57;margin:32px 0 0">${escapeHtml(footer)}<br>
<a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:#701C30">Stop reminder emails</a></p>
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
  /** The card photo (https only); a plain grey-pink tile when there is none. */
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
    return `<a href="${escapeHtml(link(e))}" style="display:block;width:96px;height:54px;overflow:hidden;border-radius:10px;background:#F0E7E4">${img}</a>`;
  };
  const items = w.events.map(e => `<tr>
<td width="96" valign="top" style="padding:14px 14px 14px 0;border-top:1px solid #E2D5D1;width:96px">${photo(e)}</td>
<td valign="top" style="padding:14px 0;border-top:1px solid #E2D5D1">
<a href="${escapeHtml(link(e))}" style="font-size:16px;line-height:22px;color:#1F110C;text-decoration:none;font-weight:bold">${escapeHtml(e.title)}</a>
<div style="font-size:14px;line-height:20px;color:#6B5E57;margin-top:4px">${escapeHtml(details(e))}</div>
</td></tr>`).join('\n');

  const html = `<!doctype html><html><body style="margin:0;background:#FCFAF3;font-family:Helvetica,Arial,sans-serif;color:#1F110C">
<div style="max-width:480px;margin:0 auto;padding:32px 24px">
<p style="${p}">${escapeHtml(greeting)}</p>
<p style="${p}">${escapeHtml(intro)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border-bottom:1px solid #E2D5D1">
${items}
</table>
<p style="margin:28px 0"><a href="${escapeHtml(allUrl)}" style="display:inline-block;background:#586964;color:#FFF5E8;text-decoration:none;font-size:16px;padding:12px 28px;border-radius:999px">See everything on this week</a></p>
<p style="font-size:12px;line-height:18px;color:#6B5E57;margin:32px 0 0">${escapeHtml(footer)}<br>
<a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:#701C30">Stop weekly emails</a></p>
</div></body></html>`;

  return { subject, text, html };
}

export interface TicketReminder {
  first_name: string | null;
  event_id: string;
  event_title: string;
  starts_at: string;
  unsubscribe_token: string;
}

/** "Sat 20 Dec, 19:00" in Porto time. */
export const eventWhen = (startsAt: string): string => {
  const d = new Date(startsAt);
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', weekday: 'short', day: 'numeric', month: 'short' }).format(d);
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  return `${day.replace(',', '')}, ${time}`;
};

/**
 * Sent when a member went to a paid event's ticket site from SYNC and never marked themselves as going.
 * The link opens SYNC with the event at the top and its "Got your ticket?" prompt, on any device.
 */
export function buildTicketReminderEmail(t: TicketReminder, opts: { appUrl: string; unsubscribeUrl: string }) {
  const name = (t.first_name ?? '').trim();
  const goingUrl = `${opts.appUrl}/?ticket=${encodeURIComponent(t.event_id)}`;
  const when = eventWhen(t.starts_at);

  const subject = `Going to ${t.event_title}? See who else is`;
  const lines = [
    `You checked out tickets for ${t.event_title} (${when}) from SYNC.`,
    "Got yours? Mark yourself as going on SYNC to join the event's group chat and see who else will be there.",
  ];
  const button = "I'm going";

  const greeting = name ? `Hi ${name},` : 'Hi,';
  const footer = "You get this because you went to this event's ticket page from SYNC.";

  const text = [
    greeting,
    '',
    ...lines,
    '',
    `${button}: ${goingUrl}`,
    '',
    footer,
    `Stop reminder emails: ${opts.unsubscribeUrl}`,
  ].join('\n');

  const html = `<!doctype html><html><body style="margin:0;background:#FCFAF3;font-family:Helvetica,Arial,sans-serif;color:#1F110C">
<div style="max-width:480px;margin:0 auto;padding:32px 24px">
<p style="font-size:16px;line-height:24px;margin:0 0 16px">${escapeHtml(greeting)}</p>
${lines.map(l => `<p style="font-size:16px;line-height:24px;margin:0 0 16px">${escapeHtml(l)}</p>`).join('\n')}
<p style="margin:24px 0"><a href="${escapeHtml(goingUrl)}" style="display:inline-block;background:#701C30;color:#FFF5E8;text-decoration:none;font-size:16px;padding:12px 28px;border-radius:999px">${escapeHtml(button)}</a></p>
<p style="font-size:12px;line-height:18px;color:#6B5E57;margin:32px 0 0">${escapeHtml(footer)}<br>
<a href="${escapeHtml(opts.unsubscribeUrl)}" style="color:#701C30">Stop reminder emails</a></p>
</div></body></html>`;

  return { subject, text, html };
}

export interface CampaignEmail {
  first_name: string | null;
  subject: string;
  html: string;
  text: string;
}

/**
 * A scheduled one-off email (public.email_campaigns) for one member: "Hi {{first_name}}," becomes
 * "Hi Ana," (or "Hi," with no name) and {{unsubscribe_url}} their own "Stop weekly emails" link.
 */
export function fillCampaignEmail(c: CampaignEmail, opts: { unsubscribeUrl: string }) {
  const name = (c.first_name ?? '').trim();
  const fill = (s: string, html: boolean) => {
    const enc = html ? escapeHtml : (x: string) => x;
    return s
      .replace(/Hi \{\{first_name\}\},/g, name ? `Hi ${enc(name)},` : 'Hi,')
      .replace(/\{\{first_name\}\}/g, enc(name))
      .replace(/\{\{unsubscribe_url\}\}/g, enc(opts.unsubscribeUrl));
  };
  return { subject: c.subject, html: fill(c.html, true), text: fill(c.text, false) };
}
