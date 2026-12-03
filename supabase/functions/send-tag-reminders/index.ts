// Reminder emails to tag the people you met, while the 72 hours after an event are open.
// Called hourly by the database job public.run_tag_reminders() (service role key from the vault).
// Who is due, and when, is decided by public.due_tag_reminders(); see
// supabase/migrations/20261204120000_tag_reminder_emails.sql.
//
// Sends nothing until RESEND_API_KEY is set in this function's secrets. Optional secrets:
//   REMINDER_FROM  sender, default "SYNC <reminders@sync-meetup.app>" (the domain must be verified in Resend)
//   APP_URL        default https://sync-meetup.app
//
// Also answers one-click unsubscribe (RFC 8058): POST ?unsubscribe=<token> from the email's
// List-Unsubscribe header. That needs no sign-in; the token is private to the member.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildReminderEmail, type Reminder } from './email.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const FROM = Deno.env.get('REMINDER_FROM') ?? 'SYNC <reminders@sync-meetup.app>';
const APP_URL = (Deno.env.get('APP_URL') ?? 'https://sync-meetup.app').replace(/\/$/, '');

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
    const { error } = await db.rpc('unsubscribe_tag_reminders', { p_token: unsubscribe });
    return json({ ok: !error }, error ? 500 : 200);
  }

  // Everything else is the hourly run, which only the service role may start.
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!(await isServiceKey(token))) return json({ error: 'Not allowed' }, 401);

  if (!RESEND_API_KEY) return json({ sent: 0, skipped: 'RESEND_API_KEY is not set' });

  const { data, error } = await db.rpc('due_tag_reminders');
  if (error) return json({ error: error.message }, 500);
  const due = (data ?? []) as (Reminder & { user_id: string; email: string })[];

  let sent = 0;
  const failed: string[] = [];
  for (const r of due) {
    const unsubscribePage = `${APP_URL}/unsubscribe?token=${r.unsubscribe_token}`;
    const oneClick = `${SUPABASE_URL}/functions/v1/send-tag-reminders?unsubscribe=${r.unsubscribe_token}`;
    const mail = buildReminderEmail(r, { appUrl: APP_URL, unsubscribeUrl: unsubscribePage, now: Date.now() });
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: FROM,
        to: [r.email],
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

    if (!res || !res.ok) {
      failed.push(`${r.event_id}:${r.kind}:${res?.status ?? 'network'}`);
      continue;
    }
    // Recorded only after a successful send, so a failure is retried next hour.
    await db.from('tag_reminder_emails').upsert(
      { user_id: r.user_id, event_id: r.event_id, kind: r.kind },
      { onConflict: 'user_id,event_id,kind', ignoreDuplicates: true },
    );
    sent += 1;
  }

  return json({ due: due.length, sent, failed });
});
