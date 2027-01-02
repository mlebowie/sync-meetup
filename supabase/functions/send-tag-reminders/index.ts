// Reminder emails to tag the people you met, while the 72 hours after an event are open, and
// connection emails: "You and Ana tagged each other" and "Ana sent you a message"
// "Still time to say hello to Ana" when neither has written after two days, and
// "Ana is waiting for your reply" after 5 days without an answer
// (public.due_connection_emails(), supabase/migrations/20261228130000_shared_interest_plan.sql).
// On Mondays, the opt-in "This week in Porto for you" email
// (public.due_weekly_emails(), supabase/migrations/20261216190000_weekly_porto_email.sql), and
// scheduled one-off event emails (public.due_campaign_emails(), 20261217150000_email_campaigns.sql).
// "Going to X? See who else is" after a trip to a paid event's ticket site with no "I'm going"
// (public.due_ticket_reminders(), supabase/migrations/20261216200000_ticket_attend_reminders.sql).
// Called hourly by the database job public.run_tag_reminders() (service role key from the vault).
// Also called for each new chat message with {"message_id": ...} (public.messages_request_push(),
// supabase/migrations/20261216120000_message_push.sql): sends only that message's push.
// And every 10 minutes with {"event_reminders": true}: pushes 24 hours and 1 hour before events
// (supabase/migrations/20261217120000_event_reminder_pushes.sql).
// Who is due, and when, is decided by public.due_tag_reminders(); see
// supabase/migrations/20261204120000_tag_reminder_emails.sql.
//
// Sends nothing until RESEND_API_KEY is set in this function's secrets. Optional secrets:
//   REMINDER_FROM  sender, default "SYNC <reminders@sync-meetup.app>" (the domain must be verified in Resend)
//   APP_URL        default https://sync-meetup.app
//   RESEND_SEGMENT_ID  segment new members join, default "Beta Testers Dec 2026"
//
// Each run also adds newly onboarded members to Resend's contacts
// (public.due_resend_contacts(), supabase/migrations/20261214160000_resend_contact_sync.sql).
//
// Also answers one-click unsubscribe (RFC 8058): POST ?unsubscribe=<token> from the email's
// List-Unsubscribe header. That needs no sign-in; the token is private to the member.
// &list=weekly stops only the weekly email; without it, reminder and connection emails stop.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildPushPayload } from 'npm:@block65/webcrypto-web-push@2.0.0';
import {
  buildConnectionEmail, buildReminderEmail, buildTicketReminderEmail, buildWeeklyEmail, fillCampaignEmail,
  type CampaignEmail, type ConnectionNote, type Reminder, type TicketReminder, type WeeklyDigest,
} from './email.ts';
import { buildEventReminderPush, buildInvitePush, buildMessagePush, buildTagPush, fillAdminPush, type EventReminder, type TagPush } from './push.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const FROM = Deno.env.get('REMINDER_FROM') ?? 'SYNC <reminders@sync-meetup.app>';
const APP_URL = (Deno.env.get('APP_URL') ?? 'https://sync-meetup.app').replace(/\/$/, '');
const SEGMENT_ID = Deno.env.get('RESEND_SEGMENT_ID') ?? 'd74b7775-6de0-4efc-8880-4c8aeb1ab749';
// Web push: both keys must be set (VAPID_PRIVATE_KEY is a secret; the public one is also in src/lib/push.ts).
const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY');
const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY');
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:hello@mail.sync-meetup.app';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function isServiceKey(token: string): Promise<boolean> {
  if (!token.startsWith('eyJ') && !token.startsWith('sb_secret_')) return false;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?page=1&per_page=1`, {
      headers: { apikey: token, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const db = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

  // One-click unsubscribe from the mail app.
  const unsubscribe = new URL(req.url).searchParams.get('unsubscribe');
  if (unsubscribe !== null) {
    if (req.method !== 'POST' || !UUID.test(unsubscribe)) return json({ ok: false }, 400);
    const weekly = new URL(req.url).searchParams.get('list') === 'weekly';
    const { error } = await db.rpc(weekly ? 'unsubscribe_weekly_email' : 'unsubscribe_tag_reminders', { p_token: unsubscribe });
    return json({ ok: !error }, error ? 500 : 200);
  }

  // Everything else is the hourly run, which only the service role may start.
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!(await isServiceKey(token))) return json({ error: 'Not allowed' }, 401);

  // A new chat message: its push only, then done.
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
  // Every 10 minutes: reminders before events (public.run_event_reminders()).
  if (body?.event_reminders === true) return json(await sendEventReminders(db));
  // A notification sent from the Notify tab on /curate (public.admin_send_push()).
  if (typeof body?.admin_push_id === 'string') {
    if (!UUID.test(body.admin_push_id)) return json({ error: 'Bad push id' }, 400);
    return json(await sendAdminPush(db, body.admin_push_id));
  }
  // A new invite (public.event_invites_request_push()).
  if (typeof body?.invite_id === 'string') {
    if (!UUID.test(body.invite_id)) return json({ error: 'Bad invite id' }, 400);
    return json(await sendInvitePush(db, body.invite_id));
  }
  if (typeof body?.message_id === 'string') {
    if (!UUID.test(body.message_id)) return json({ error: 'Bad message id' }, 400);
    return json(await sendMessagePush(db, body.message_id));
  }

  // Push notifications go out whether or not emails are set up.
  const push = await sendTagPushes(db);
  const chatFiles = await clearFiles(db, 'chat-media', 'orphan_chat_media');
  const eventPhotoFiles = await clearFiles(db, 'event-photos', 'orphan_event_photos');

  if (!RESEND_API_KEY) return json({ sent: 0, push, chatFiles, eventPhotoFiles, skipped: 'RESEND_API_KEY is not set' });

  const contacts = await syncContacts(db);

  const { data, error } = await db.rpc('due_tag_reminders');
  if (error) return json({ error: error.message }, 500);
  const due = (data ?? []) as (Reminder & { user_id: string; email: string })[];

  // One email through Resend, with one-click unsubscribe headers. True when it was accepted.
  const send = async (
    to: string,
    unsubscribeToken: string,
    build: (unsubscribeUrl: string) => { subject: string; text: string; html: string },
    list: 'reminders' | 'weekly' = 'reminders',
  ) => {
    const listParam = list === 'weekly' ? '&list=weekly' : '';
    const unsubscribePage = `${APP_URL}/unsubscribe?token=${unsubscribeToken}${listParam}`;
    const oneClick = `${SUPABASE_URL}/functions/v1/send-tag-reminders?unsubscribe=${unsubscribeToken}${listParam}`;
    const mail = build(unsubscribePage);
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: FROM,
        to: [to],
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        headers: {
          'List-Unsubscribe': `<${oneClick}>, <${unsubscribePage}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      }),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    return res?.ok ? null : String(res?.status ?? 'network');
  };

  let sent = 0;
  const failed: string[] = [];
  for (const r of due) {
    const problem = await send(r.email, r.unsubscribe_token, url =>
      buildReminderEmail(r, { appUrl: APP_URL, unsubscribeUrl: url, now: Date.now() }));
    if (problem) {
      failed.push(`${r.event_id}:${r.kind}:${problem}`);
      continue;
    }
    // Recorded only after a successful send, so a failure is retried next hour.
    await db.from('tag_reminder_emails').upsert(
      { user_id: r.user_id, event_id: r.event_id, kind: r.kind },
      { onConflict: 'user_id,event_id,kind', ignoreDuplicates: true },
    );
    sent += 1;
  }

  // Connection emails: "You and Ana tagged each other" and "Ana sent you a message".
  const { data: notes, error: notesError } = await db.rpc('due_connection_emails');
  if (notesError) return json({ contacts, due: due.length, sent, failed, connections: { error: notesError.message } }, 500);
  const connectionDue = (notes ?? []) as (ConnectionNote & { user_id: string; email: string })[];
  let connectionSent = 0;
  for (const n of connectionDue) {
    const problem = await send(n.email, n.unsubscribe_token, url =>
      buildConnectionEmail(n, { appUrl: APP_URL, unsubscribeUrl: url }));
    if (problem) {
      failed.push(`${n.connection_id}:${n.kind}:${problem}`);
      continue;
    }
    // Recorded only after a successful send, so a failure is retried next hour.
    await db.from('connection_emails').insert({ user_id: n.user_id, connection_id: n.connection_id, kind: n.kind });
    connectionSent += 1;
  }

  // "Going to X? See who else is": went to a ticket site from SYNC, never marked as going.
  const { data: tickets, error: ticketsError } = await db.rpc('due_ticket_reminders');
  const ticketDue = (tickets ?? []) as (TicketReminder & { user_id: string; email: string })[];
  let ticketSent = 0;
  for (const t of ticketDue) {
    const problem = await send(t.email, t.unsubscribe_token, url =>
      buildTicketReminderEmail(t, { appUrl: APP_URL, unsubscribeUrl: url }));
    if (problem) {
      failed.push(`${t.event_id}:ticket:${problem}`);
      continue;
    }
    // Recorded only after a successful send, so a failure is retried next hour.
    await db.from('ticket_reminder_emails').upsert(
      { user_id: t.user_id, event_id: t.event_id },
      { onConflict: 'user_id,event_id', ignoreDuplicates: true },
    );
    ticketSent += 1;
  }

  // Mondays: "This week in Porto for you" (opt-in). The database returns nobody on other days.
  const { data: weeks, error: weeksError } = await db.rpc('due_weekly_emails');
  const weeklyDue = (weeks ?? []) as (WeeklyDigest & { user_id: string; email: string })[];
  let weeklySent = 0;
  for (const w of weeklyDue) {
    if (!w.events?.length) continue;
    const problem = await send(w.email, w.unsubscribe_token, url =>
      buildWeeklyEmail(w, { appUrl: APP_URL, unsubscribeUrl: url }), 'weekly');
    if (problem) {
      failed.push(`weekly:${w.week_start}:${problem}`);
      continue;
    }
    // Recorded only after a successful send, so a failure is retried next hour.
    await db.from('weekly_emails').upsert(
      { user_id: w.user_id, week_start: w.week_start, event_ids: w.events.map(e => e.id) },
      { onConflict: 'user_id,week_start', ignoreDuplicates: true },
    );
    weeklySent += 1;
  }

  // Scheduled one-off event emails (public.email_campaigns), to members with the weekly email on.
  const { data: camp, error: campError } = await db.rpc('due_campaign_emails');
  const campaignDue = (camp ?? []) as (CampaignEmail & { campaign_id: string; user_id: string; email: string; unsubscribe_token: string })[];
  let campaignSent = 0;
  for (const c of campaignDue) {
    const problem = await send(c.email, c.unsubscribe_token, url => fillCampaignEmail(c, { unsubscribeUrl: url }), 'weekly');
    if (problem) {
      failed.push(`campaign:${c.campaign_id}:${problem}`);
      continue;
    }
    // Recorded only after a successful send, so a failure is retried next hour.
    await db.from('email_campaign_sends').upsert(
      { campaign_id: c.campaign_id, user_id: c.user_id },
      { onConflict: 'campaign_id,user_id', ignoreDuplicates: true },
    );
    campaignSent += 1;
  }

  return json({
    contacts, due: due.length, sent, push, chatFiles, eventPhotoFiles,
    connections: { due: connectionDue.length, sent: connectionSent },
    tickets: ticketsError ? { error: ticketsError.message } : { due: ticketDue.length, sent: ticketSent },
    weekly: weeksError ? { error: weeksError.message } : { due: weeklyDue.length, sent: weeklySent },
    campaigns: campError ? { error: campError.message } : { due: campaignDue.length, sent: campaignSent },
    failed,
  }, weeksError || ticketsError || campError ? 500 : 200);
});

// Deletes files nothing uses any more, after a removed connection, a deleted account or a send that
// failed: chat photos and videos (public.orphan_chat_media(), 20261228140000) and event photos
// (public.orphan_event_photos(), 20270101150000).
async function clearFiles(db: ReturnType<typeof createClient>, bucket: string, list: string) {
  const { data, error } = await db.rpc(list);
  if (error) return { error: error.message };
  const paths = ((data ?? []) as { path: string }[]).map(r => r.path);
  if (!paths.length) return { removed: 0 };
  const { error: removeError } = await db.storage.from(bucket).remove(paths);
  return removeError ? { error: removeError.message } : { removed: paths.length };
}

// Adds newly onboarded members to Resend's contacts and to SEGMENT_ID. A member already in
// Resend (from a survey, say) is only added to the segment. Stamped after success, so a
// failure is retried next hour.
async function syncContacts(db: ReturnType<typeof createClient>) {
  const { data, error } = await db.rpc('due_resend_contacts');
  if (error) return { error: error.message };
  const due = (data ?? []) as { user_id: string; email: string; first_name: string | null; last_name: string | null }[];
  const headers = { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' };
  let added = 0;
  const failed: string[] = [];
  for (const c of due) {
    const created = await fetch('https://api.resend.com/contacts', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        email: c.email,
        first_name: c.first_name ?? undefined,
        last_name: c.last_name ?? undefined,
        segments: [{ id: SEGMENT_ID }],
      }),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    let ok = !!created?.ok;
    if (!ok) {
      // Most likely the contact already exists: put it in the segment instead.
      const joined = await fetch(
        `https://api.resend.com/contacts/${encodeURIComponent(c.email)}/segments/${SEGMENT_ID}`,
        { method: 'POST', headers, signal: AbortSignal.timeout(15_000) },
      ).catch(() => null);
      ok = !!joined?.ok;
      if (!ok) failed.push(`${c.user_id}:${created?.status ?? 'network'}/${joined?.status ?? 'network'}`);
    }
    if (ok) {
      await db.from('profiles').update({ resend_synced_at: new Date().toISOString() }).eq('id', c.user_id);
      added += 1;
    }
    // Resend allows a few requests a second.
    await new Promise(r => setTimeout(r, 300));
  }
  return { due: due.length, added, failed };
}

// "Who did you click with" as a push notification, to every device the member turned them on for.
// Recorded once any device accepts it. A device the push service no longer knows (404/410) is
// removed; anything else is retried next hour.
async function sendTagPushes(db: ReturnType<typeof createClient>) {
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return { skipped: 'VAPID keys are not set' };
  const { data, error } = await db.rpc('due_tag_pushes');
  if (error) return { error: error.message };
  type Sub = { id: string; endpoint: string; p256dh: string; auth: string };
  const due = (data ?? []) as (TagPush & { user_id: string; subscriptions: Sub[] })[];
  const vapid = { subject: VAPID_SUBJECT, publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY };
  let sent = 0;
  let removed = 0;
  const failed: string[] = [];
  for (const p of due) {
    const message = buildTagPush(p, { now: Date.now() });
    let delivered = false;
    for (const sub of p.subscriptions) {
      try {
        const payload = await buildPushPayload(
          { data: JSON.stringify(message), options: { ttl: 6 * 3600, urgency: 'normal' } },
          { endpoint: sub.endpoint, expirationTime: null, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          vapid,
        );
        const res = await fetch(sub.endpoint, { ...payload, signal: AbortSignal.timeout(15_000) });
        if (res.ok) {
          delivered = true;
          await db.from('push_subscriptions').update({ last_used_at: new Date().toISOString() }).eq('id', sub.id);
        } else if (res.status === 404 || res.status === 410) {
          await db.from('push_subscriptions').delete().eq('id', sub.id);
          removed += 1;
        } else {
          failed.push(`${p.event_id}:${p.kind}:${res.status}`);
        }
      } catch (e) {
        failed.push(`${p.event_id}:${p.kind}:${e instanceof Error ? e.message : 'error'}`);
      }
    }
    if (delivered) {
      await db.from('tag_reminder_pushes').upsert(
        { user_id: p.user_id, event_id: p.event_id, kind: p.kind },
        { onConflict: 'user_id,event_id,kind', ignoreDuplicates: true },
      );
      sent += 1;
    }
  }
  return { due: due.length, sent, removed, failed };
}

type PushSub = { id: string; endpoint: string; p256dh: string; auth: string };

/** Sends one message to each device; removes devices the push service says are gone. */
async function pushToDevices(db: ReturnType<typeof createClient>, subs: PushSub[], message: unknown, ttl: number) {
  const vapid = { subject: VAPID_SUBJECT, publicKey: VAPID_PUBLIC_KEY!, privateKey: VAPID_PRIVATE_KEY! };
  let delivered = 0;
  let removed = 0;
  const failed: string[] = [];
  for (const sub of subs) {
    try {
      const payload = await buildPushPayload(
        { data: JSON.stringify(message), options: { ttl, urgency: 'high' } },
        { endpoint: sub.endpoint, expirationTime: null, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        vapid,
      );
      const res = await fetch(sub.endpoint, { ...payload, signal: AbortSignal.timeout(15_000) });
      if (res.ok) {
        delivered += 1;
        await db.from('push_subscriptions').update({ last_used_at: new Date().toISOString() }).eq('id', sub.id);
      } else if (res.status === 404 || res.status === 410) {
        await db.from('push_subscriptions').delete().eq('id', sub.id);
        removed += 1;
      } else {
        failed.push(String(res.status));
      }
    } catch (e) {
      failed.push(e instanceof Error ? e.message : 'error');
    }
  }
  return { delivered, removed, failed };
}

/** "Ana sent you a message" to the recipient's devices (public.message_push_target decides who and when). */
async function sendMessagePush(db: ReturnType<typeof createClient>, messageId: string) {
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return { skipped: 'VAPID keys are not set' };
  const { data, error } = await db.rpc('message_push_target', { p_message_id: messageId });
  if (error) return { error: error.message };
  const targets = (data ?? []) as { sender_id: string; sender_first_name: string | null; subscriptions: PushSub[] }[];
  const results = [];
  for (const t of targets) results.push(await pushToDevices(db, t.subscriptions, buildMessagePush(t), 24 * 3600));
  return { targets: targets.length, results };
}

/** "Ana invited you to …" to the invited person's devices (public.invite_push_target decides). */
async function sendInvitePush(db: ReturnType<typeof createClient>, inviteId: string) {
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return { skipped: 'VAPID keys are not set' };
  const { data, error } = await db.rpc('invite_push_target', { p_invite_id: inviteId });
  if (error) return { error: error.message };
  const targets = (data ?? []) as (Parameters<typeof buildInvitePush>[0] & { subscriptions: PushSub[] })[];
  const results = [];
  for (const t of targets) results.push(await pushToDevices(db, t.subscriptions, buildInvitePush(t), 24 * 3600));
  return { targets: targets.length, results };
}

/** Pushes 24 hours and 1 hour before events members registered for; each one recorded once delivered. */
async function sendEventReminders(db: ReturnType<typeof createClient>) {
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return { skipped: 'VAPID keys are not set' };
  const { data, error } = await db.rpc('due_event_reminder_pushes');
  if (error) return { error: error.message };
  const due = (data ?? []) as (EventReminder & { user_id: string; subscriptions: PushSub[] })[];
  let sent = 0;
  const failed: string[] = [];
  for (const r of due) {
    const res = await pushToDevices(db, r.subscriptions, buildEventReminderPush(r), r.kind === 'hour' ? 3600 : 12 * 3600);
    failed.push(...res.failed.map(f => `${r.event_id}:${r.kind}:${f}`));
    // Recorded when a device took it, or when every device was gone, so it isn't retried forever.
    if (res.delivered > 0 || res.removed === r.subscriptions.length) {
      await db.from('event_reminder_pushes').upsert(
        { user_id: r.user_id, event_id: r.event_id, kind: r.kind },
        { onConflict: 'user_id,event_id,kind', ignoreDuplicates: true },
      );
      if (res.delivered > 0) sent += 1;
    }
  }
  return { due: due.length, sent, failed };
}

/** Delivers one notification from the Notify tab, then records how many devices took it. */
async function sendAdminPush(db: ReturnType<typeof createClient>, pushId: string) {
  const { data: row } = await db.from('admin_pushes').select('title, body, url, sent_at').eq('id', pushId).maybeSingle();
  if (!row) return { error: 'No such notification' };
  if (row.sent_at) return { skipped: 'Already sent' };
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return { skipped: 'VAPID keys are not set' };
  const { data, error } = await db.rpc('admin_push_targets', { p_push_id: pushId });
  if (error) return { error: error.message };
  const targets = (data ?? []) as { first_name: string | null; founding_member_no: number | null; subscriptions: PushSub[] }[];
  let devices = 0;
  let delivered = 0;
  const failed: string[] = [];
  for (const t of targets) {
    const message = { title: fillAdminPush(row.title, t), body: fillAdminPush(row.body, t), url: row.url };
    const r = await pushToDevices(db, t.subscriptions, message, 24 * 3600);
    devices += t.subscriptions.length;
    delivered += r.delivered;
    failed.push(...r.failed);
  }
  await db.from('admin_pushes')
    .update({ sent_at: new Date().toISOString(), members: targets.length, devices, delivered })
    .eq('id', pushId);
  return { members: targets.length, devices, delivered, failed };
}
