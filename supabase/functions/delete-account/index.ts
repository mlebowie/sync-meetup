// Delete a SYNC account, confirmed twice: once in the app, once from a link sent by email.
//
//   POST { action: 'request' }          signed in (Authorization: Bearer <member's access token>).
//                                       Emails a one-time link to the account's address.
//   POST { action: 'check', token }     no sign-in. Says whether the link is still valid.
//   POST { action: 'confirm', token }   no sign-in (the emailed link proves it's their inbox).
//                                       Deletes the account and everything that belongs to it.
//
// Only a hash of the link's token is stored (public.account_deletion_requests, see
// supabase/migrations/20261216120000_remove_connection_and_delete_account.sql).
// Deleting the auth user removes the member's rows through ON DELETE CASCADE; this function also
// clears email_log (no foreign key) and removes the member from Resend's contacts.
//
// Uses the same secrets as send-tag-reminders: RESEND_API_KEY, REMINDER_FROM, APP_URL.
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildConfirmEmail, buildDeletedEmail, LINK_HOURS } from './email.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const FROM = Deno.env.get('REMINDER_FROM') ?? 'SYNC <reminders@sync-meetup.app>';
const APP_URL = (Deno.env.get('APP_URL') ?? 'https://sync-meetup.app').replace(/\/$/, '');
// The admin account runs the curate page; it can't be deleted from the app by accident.
const PROTECTED = ['emiliexw@gmail.com'];
// Don't send another link within this many seconds of the last one.
const RESEND_AFTER_S = 60;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const TOKEN = /^[0-9a-f]{64}$/;

const sha256 = async (s: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');

const newToken = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');

async function sendEmail(to: string, mail: { subject: string; text: string; html: string }) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [to], subject: mail.subject, text: mail.text, html: mail.html }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  return !!res?.ok;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Not allowed' }, 405);
  const db = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

  let body: { action?: string; token?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Bad request' }, 400);
  }

  // ── 1. First confirmation (in the app): email the link ─────────────────
  if (body.action === 'request') {
    if (!RESEND_API_KEY) return json({ error: 'Email is not set up yet, so accounts cannot be deleted from the app.' }, 503);
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: auth, error: authError } = await db.auth.getUser(jwt);
    const user = auth?.user;
    if (authError || !user?.email) return json({ error: 'Sign in again to delete your account.' }, 401);
    if (PROTECTED.includes(user.email.toLowerCase())) {
      return json({ error: 'The admin account can’t be deleted from the app.' }, 403);
    }

    const { data: pending } = await db
      .from('account_deletion_requests')
      .select('requested_at')
      .eq('user_id', user.id)
      .maybeSingle();
    if (pending && Date.now() - Date.parse(pending.requested_at) < RESEND_AFTER_S * 1000) {
      return json({ ok: true, email: user.email }); // the link just sent is still on its way
    }

    const token = newToken();
    const { error: saveError } = await db.from('account_deletion_requests').upsert({
      user_id: user.id,
      token_hash: await sha256(token),
      requested_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + LINK_HOURS * 3_600_000).toISOString(),
    });
    if (saveError) return json({ error: 'Something went wrong. Please try again.' }, 500);

    const { data: profile } = await db.from('profiles').select('first_name').eq('id', user.id).maybeSingle();
    const sent = await sendEmail(
      user.email,
      buildConfirmEmail(profile?.first_name ?? null, `${APP_URL}/delete-account?token=${token}`),
    );
    if (!sent) {
      await db.from('account_deletion_requests').delete().eq('user_id', user.id);
      return json({ error: "We couldn't send the email. Please try again in a few minutes." }, 502);
    }
    return json({ ok: true, email: user.email });
  }

  // ── 2. Second confirmation (from the emailed link) ─────────────────────
  if (body.action === 'check' || body.action === 'confirm') {
    const token = (body.token ?? '').toLowerCase();
    if (!TOKEN.test(token)) return json({ valid: false });
    const { data: request } = await db
      .from('account_deletion_requests')
      .select('user_id, expires_at')
      .eq('token_hash', await sha256(token))
      .maybeSingle();
    if (!request || Date.parse(request.expires_at) < Date.now()) return json({ valid: false });

    const { data: found } = await db.auth.admin.getUserById(request.user_id);
    const user = found?.user;
    if (!user) return json({ valid: false });
    const { data: profile } = await db.from('profiles').select('first_name').eq('id', user.id).maybeSingle();
    const firstName = profile?.first_name ?? null;

    if (body.action === 'check') return json({ valid: true, firstName });

    // Rows without a foreign key to the account.
    await db.from('email_log').delete().eq('user_id', user.id);

    // Everything else goes with the auth user (ON DELETE CASCADE / SET NULL).
    const { error: deleteError } = await db.auth.admin.deleteUser(user.id);
    if (deleteError) return json({ error: 'Something went wrong. Please try again.' }, 500);

    // After the account is gone: take them off the mailing list and send a last note.
    if (user.email && RESEND_API_KEY) {
      await fetch(`https://api.resend.com/contacts/${encodeURIComponent(user.email)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${RESEND_API_KEY}` },
        signal: AbortSignal.timeout(15_000),
      }).catch(() => null);
      await sendEmail(user.email, buildDeletedEmail(firstName, APP_URL));
    }
    return json({ deleted: true });
  }

  return json({ error: 'Bad request' }, 400);
});
