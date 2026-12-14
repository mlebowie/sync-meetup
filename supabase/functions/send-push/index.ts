// Web push for SYNC notifications (migration 20261214170000_notifications_and_push.sql).
//
// Called by the database when notifications are added (trigger) and every 10 minutes (retry job),
// always with the service role key. Each call claims the rows not pushed yet and sends each one to
// every device where that member turned notifications on.
//
// Sends nothing until these secrets are set for the function:
//   VAPID_PUBLIC_KEY   same value as VITE_VAPID_PUBLIC_KEY in Vercel
//   VAPID_PRIVATE_KEY
//   VAPID_SUBJECT      optional, default "mailto:hello@sync-meetup.app"
// Create the key pair once with: npx web-push generate-vapid-keys
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { buildPayload, outcomeFor, type PushRow } from './payload.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY');
const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY');
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:hello@sync-meetup.app';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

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

interface Subscription { id: string; user_id: string; endpoint: string; p256dh: string; auth: string }

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!(await isServiceKey(token))) return json({ error: 'Not allowed' }, 401);

  // Without keys, leave every row unclaimed so they go out once the keys are set (within 24 hours).
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return json({ sent: 0, skipped: 'VAPID keys are not set' });
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  const db = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
  const { data: claimed, error } = await db.rpc('claim_push_batch', { p_limit: 200 });
  if (error) return json({ error: error.message }, 500);
  const rows = (claimed ?? []) as PushRow[];
  if (!rows.length) return json({ claimed: 0, sent: 0 });

  const userIds = [...new Set(rows.map(r => r.user_id))];
  const { data: subs, error: subsError } = await db
    .from('push_subscriptions')
    .select('id, user_id, endpoint, p256dh, auth')
    .in('user_id', userIds);
  if (subsError) {
    // Release the batch so the next run tries again.
    await db.from('notifications').update({ pushed_at: null }).in('id', rows.map(r => r.id));
    return json({ error: subsError.message }, 500);
  }
  const byUser = new Map<string, Subscription[]>();
  for (const s of (subs ?? []) as Subscription[]) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s]);

  let sent = 0;
  const gone = new Set<string>();
  const retry: string[] = [];

  for (const row of rows) {
    const devices = byUser.get(row.user_id) ?? [];
    if (!devices.length) continue; // Bell only: nothing to push to.
    const payload = JSON.stringify(buildPayload(row));
    let needsRetry = false;
    await Promise.all(devices.map(async d => {
      let status: number | null = null;
      try {
        const res = await webpush.sendNotification(
          { endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } },
          payload,
          { TTL: 60 * 60 * 24, urgency: 'normal', timeout: 15_000 },
        );
        status = res.statusCode;
      } catch (e) {
        status = (e as { statusCode?: number }).statusCode ?? null;
      }
      const outcome = outcomeFor(status);
      if (outcome === 'sent') sent += 1;
      else if (outcome === 'gone') gone.add(d.id);
      else if (outcome === 'retry') needsRetry = true;
    }));
    if (needsRetry) retry.push(row.id);
  }

  if (gone.size) await db.from('push_subscriptions').delete().in('id', [...gone]);
  // Released rows are claimed again by a later run (up to 3 attempts in all). A row that reached
  // some devices but not others may reach the first ones twice; the shared tag replaces it there.
  if (retry.length) await db.from('notifications').update({ pushed_at: null }).in('id', retry);

  return json({ claimed: rows.length, sent, removedSubscriptions: gone.size, retry: retry.length });
});
