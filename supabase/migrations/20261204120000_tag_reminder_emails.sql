-- SYNC: reminder emails to tag the people you met, while the 72 hours after an event are open.
--
-- Who gets them: every member who registered for a live event, unless they switched reminder
-- emails off (profile switch, or the unsubscribe link in each email). Decided 2026-12-03:
-- treated as a service email about an event they registered for, on by default, easy to turn off.
--
-- When (Porto time, only between 10:00 and 20:59 so nobody is emailed at night):
--   * "first": from 2 hours after the event ends, while more than 16 hours of tagging are left.
--   * "last":  in the last 16 hours (stops 1 hour before the window closes).
--   Both stop as soon as the member has tagged someone from that event. Each is sent at most once.
--
-- The hourly job calls the send-tag-reminders edge function, which sends nothing until an email
-- service key (RESEND_API_KEY) is set in the function's secrets.
--
-- This file adds rules only. It does not change auth settings, email settings, public.user_roles,
-- is_sync_admin() or any existing RLS policy.

begin;

-- 1. The member's choice, and a private token for the one-click unsubscribe link.
alter table public.profiles
  add column if not exists email_reminders boolean not null default true,
  add column if not exists reminder_unsubscribe_token uuid not null default gen_random_uuid();
create unique index if not exists profiles_reminder_unsubscribe_token_idx
  on public.profiles (reminder_unsubscribe_token);

-- 2. What was sent, so nobody gets the same reminder twice. Only the service role touches it.
create table if not exists public.tag_reminder_emails (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  kind text not null check (kind in ('first', 'last')),
  sent_at timestamptz not null default now(),
  unique (user_id, event_id, kind)
);
alter table public.tag_reminder_emails enable row level security;
revoke all on public.tag_reminder_emails from anon, authenticated;
-- No policies: members can't read or write it; the edge function uses the service role.

-- 3. Who is due a reminder right now.
create or replace function public.due_tag_reminders()
returns table (
  user_id uuid, email text, first_name text, event_id uuid, event_title text,
  kind text, closes_at timestamptz, unsubscribe_token uuid
)
language sql stable security definer set search_path = public as $$
  with open_windows as (
    select a.user_id, e.id as event_id, e.title,
           event_effective_end(e.starts_at, e.ends_at) as ended_at,
           event_effective_end(e.starts_at, e.ends_at) + interval '72 hours' as closes_at
      from attendance a
      join events e on e.id = a.event_id
     where now() between event_effective_end(e.starts_at, e.ends_at)
                     and event_effective_end(e.starts_at, e.ends_at) + interval '72 hours'
  ),
  due as (
    select w.*,
           case
             when now() >= w.closes_at - interval '16 hours' then 'last'
             when now() >= w.ended_at + interval '2 hours' then 'first'
           end as kind
      from open_windows w
  )
  select d.user_id, u.email::text, p.first_name, d.event_id, d.title, d.kind, d.closes_at,
         p.reminder_unsubscribe_token
    from due d
    join auth.users u on u.id = d.user_id
    join profiles p   on p.id = d.user_id
   where d.kind is not null
     and now() < d.closes_at - interval '1 hour'
     and extract(hour from now() at time zone 'Europe/Lisbon') between 10 and 20
     and p.email_reminders
     and u.email is not null
     and not exists (select 1 from signals s where s.tagger_id = d.user_id and s.event_id = d.event_id)
     and not exists (select 1 from tag_reminder_emails r
                      where r.user_id = d.user_id and r.event_id = d.event_id and r.kind = d.kind)
   order by d.closes_at
   limit 200;
$$;
revoke execute on function public.due_tag_reminders() from public, anon, authenticated;
grant execute on function public.due_tag_reminders() to service_role;

-- 4. One-click unsubscribe from the link in the email (no sign-in needed; the token is private).
create or replace function public.unsubscribe_tag_reminders(p_token uuid)
returns boolean language sql volatile security definer set search_path = public as $$
  with done as (
    update profiles set email_reminders = false
     where reminder_unsubscribe_token = p_token
    returning 1
  )
  select exists (select 1 from done);
$$;
revoke execute on function public.unsubscribe_tag_reminders(uuid) from public;
grant execute on function public.unsubscribe_tag_reminders(uuid) to anon, authenticated, service_role;

-- 5. Hourly job: calls the edge function the same way the auto-curator does.
create or replace function public.run_tag_reminders()
returns bigint language sql security definer set search_path = public as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'sync_project_url') || '/functions/v1/send-tag-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'sync_service_role_key')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$$;
revoke execute on function public.run_tag_reminders() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('sync-tag-reminders')
      where exists (select 1 from cron.job where jobname = 'sync-tag-reminders');
    perform cron.schedule('sync-tag-reminders', '5 * * * *', 'select public.run_tag_reminders()');
  end if;
end $$;

commit;
