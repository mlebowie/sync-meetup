-- SYNC: in-app notifications (the bell) and web push, Dec 2026.
--
-- One row in public.notifications is one message to one member: a title, a short text and an
-- in-app link. The bell reads these rows live (Supabase Realtime). Each new row is also sent as a
-- web push to every device where that member turned notifications on, so a message reaches them
-- whether SYNC is open or not, and is never written twice.
--
-- Where rows come from:
--   * "tag_reminder": queue_tag_notifications(), run by the hourly send-tag-reminders job. Once per
--     member and event, from 30 minutes after the event ends, while tagging is open and they haven't
--     tagged anyone from it yet. Only between 09:00 and 21:59 Porto time, so phones stay quiet at night.
--   * "review_and_tag": notify_checked_in(event), the host's "Notify everyone who checked in" button.
--     Admin only, once per event, from the end of the event until tagging closes.
--
-- Push delivery: an insert trigger asks the send-push edge function to run (pg_net, with the same
-- vault secrets as the reminder job), and a 10-minute job retries anything left. send-push sends
-- nothing until the VAPID keys are set in its secrets.
--
-- Members can read their own rows and mark them read, and save or remove their own push
-- subscriptions through two functions. Nothing else is writable by members.
--
-- This file adds tables, functions, a trigger and a scheduled job. It does not change auth
-- settings, public.user_roles, is_sync_admin() or any existing RLS policy.

begin;

-- ─────────────────────────────────────────────────────────────
-- 1. Notifications
-- ─────────────────────────────────────────────────────────────
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('tag_reminder', 'review_and_tag', 'host_message')),
  title text not null check (char_length(title) between 1 and 140),
  body text not null default '' check (char_length(body) <= 300),
  -- In-app paths only ("/?tag=<event id>"), never another site.
  url text not null default '/' check (url ~ '^/[^/]' or url = '/'),
  event_id uuid references public.events (id) on delete cascade,
  -- The same message is never queued twice for a member (e.g. 'tag_reminder:<event id>').
  dedupe_key text,
  read_at timestamptz,
  pushed_at timestamptz,
  push_attempts integer not null default 0,
  created_at timestamptz not null default now()
);
create unique index if not exists notifications_dedupe
  on public.notifications (user_id, dedupe_key) where dedupe_key is not null;
create index if not exists notifications_user_recent
  on public.notifications (user_id, created_at desc);
create index if not exists notifications_push_queue
  on public.notifications (created_at) where pushed_at is null;

alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

drop policy if exists "Members read their own notifications" on public.notifications;
create policy "Members read their own notifications" on public.notifications
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "Members mark their own notifications read" on public.notifications;
create policy "Members mark their own notifications read" on public.notifications
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Live bell: Realtime only delivers rows the member may select.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────
-- 2. Push subscriptions (one per browser or installed app)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://'),
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
-- No policies: members go through the two functions below; send-push uses the service role.

-- Saves this device for the signed-in member. A device that last belonged to someone else
-- (shared phone, signed out and in) moves to the member now signed in.
create or replace function public.save_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null
) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in to turn on notifications'; end if;
  if p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000
     or char_length(coalesce(p_p256dh, '')) not between 1 and 200
     or char_length(coalesce(p_auth, '')) not between 1 and 100 then
    raise exception 'Not a valid push subscription';
  end if;
  insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, last_seen_at = now();
end $$;
revoke execute on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

create or replace function public.delete_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;
revoke execute on function public.delete_push_subscription(text) from public, anon;
grant execute on function public.delete_push_subscription(text) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 3. Tag reminders in the bell (and on phones)
-- ─────────────────────────────────────────────────────────────
create or replace function public.queue_tag_notifications()
returns integer language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
  if extract(hour from now() at time zone 'Europe/Lisbon') not between 9 and 21 then return 0; end if;
  insert into notifications (user_id, kind, title, body, url, event_id, dedupe_key)
  select a.user_id, 'tag_reminder',
         left('Who did you click with at ' || e.title, 139) || '?',
         'Rate it and tag up to 3 people you''d like to see again.',
         '/?tag=' || e.id, e.id, 'tag_reminder:' || e.id
    from attendance a
    join events e on e.id = a.event_id
   where now() >= event_effective_end(e.starts_at, e.ends_at) + interval '30 minutes'
     and now() <  event_effective_end(e.starts_at, e.ends_at) + interval '71 hours'
     and not exists (select 1 from signals s where s.tagger_id = a.user_id and s.event_id = e.id)
     -- The host already asked them for this event.
     and not exists (select 1 from notifications n
                      where n.user_id = a.user_id and n.dedupe_key = 'review_and_tag:' || e.id)
  on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke execute on function public.queue_tag_notifications() from public, anon, authenticated;
grant execute on function public.queue_tag_notifications() to service_role;

-- ─────────────────────────────────────────────────────────────
-- 4. Host: "Notify everyone who checked in" (review the event and tag each other)
-- ─────────────────────────────────────────────────────────────
create or replace function public.notify_checked_in(p_event_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_event events%rowtype;
  v_end timestamptz;
  v_count integer;
begin
  if not coalesce(public.is_sync_admin(), false) then raise exception 'Only hosts can notify attendees'; end if;
  select * into v_event from events where id = p_event_id;
  if not found then raise exception 'Event not found'; end if;
  v_end := event_effective_end(v_event.starts_at, v_event.ends_at);
  if now() < v_end then
    raise exception 'You can notify attendees once the event has ended';
  end if;
  if now() > v_end + interval '71 hours' then
    raise exception 'Tagging for this event has closed';
  end if;

  insert into notifications (user_id, kind, title, body, url, event_id, dedupe_key)
  select a.user_id, 'review_and_tag',
         left('How was ' || v_event.title, 139) || '?',
         'Rate the event and tag the people you met, so you can find each other again.',
         '/?tag=' || v_event.id, v_event.id, 'review_and_tag:' || v_event.id
    from attendance a
   where a.event_id = v_event.id and a.confirmed_at is not null
  on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke execute on function public.notify_checked_in(uuid) from public, anon;
grant execute on function public.notify_checked_in(uuid) to authenticated;

-- Has the host already sent it? (For the button's label.)
create or replace function public.checked_in_notified(p_event_id uuid)
returns timestamptz language sql stable security definer set search_path = public as $$
  select case when coalesce(public.is_sync_admin(), false) then
    (select min(created_at) from notifications where dedupe_key = 'review_and_tag:' || p_event_id)
  end;
$$;
revoke execute on function public.checked_in_notified(uuid) from public, anon;
grant execute on function public.checked_in_notified(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 5. Push delivery
-- ─────────────────────────────────────────────────────────────
-- send-push claims a batch so the trigger and the retry job never send the same row twice.
-- A claimed row whose push failed for a passing reason is released by send-push (pushed_at null
-- again) and retried, up to 3 attempts, for 24 hours.
create or replace function public.claim_push_batch(p_limit integer default 200)
returns table (id uuid, user_id uuid, title text, body text, url text, event_id uuid, kind text)
language sql security definer set search_path = public as $$
  update notifications n
     set pushed_at = now(), push_attempts = n.push_attempts + 1
   where n.id in (
     select x.id from notifications x
      where x.pushed_at is null and x.read_at is null
        and x.push_attempts < 3
        and x.created_at > now() - interval '24 hours'
      order by x.created_at
      limit greatest(1, least(p_limit, 500))
      for update skip locked)
  returning n.id, n.user_id, n.title, n.body, n.url, n.event_id, n.kind;
$$;
revoke execute on function public.claim_push_batch(integer) from public, anon, authenticated;
grant execute on function public.claim_push_batch(integer) to service_role;

create or replace function public.run_send_push()
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_url text := (select decrypted_secret from vault.decrypted_secrets where name = 'sync_project_url');
  v_key text := (select decrypted_secret from vault.decrypted_secrets where name = 'sync_service_role_key');
begin
  if v_url is null or v_key is null then return null; end if;
  return net.http_post(
    url := v_url || '/functions/v1/send-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end $$;
revoke execute on function public.run_send_push() from public, anon, authenticated;

-- New rows: push straight away. Never blocks the insert if the call can't be queued.
create or replace function public.notifications_push_now()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    perform public.run_send_push();
  exception when others then
    -- The 10-minute job picks it up.
  end;
  return null;
end $$;

drop trigger if exists notifications_push_now on public.notifications;
create trigger notifications_push_now
  after insert on public.notifications
  for each statement execute function public.notifications_push_now();

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('sync-send-push')
      where exists (select 1 from cron.job where jobname = 'sync-send-push');
    perform cron.schedule('sync-send-push', '*/10 * * * *', 'select public.run_send_push()');
  end if;
end $$;

commit;
