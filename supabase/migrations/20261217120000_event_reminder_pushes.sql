-- SYNC: push notifications before an event a member registered for.
--
--   * "day":  24 hours before it starts. If that falls at night in Porto (22:00 to 08:59), it goes
--             out at 21:00 the evening before instead. Skipped when the event is under 2 hours away
--             (the "hour" one covers it). Never sent between 22:00 and 08:59 Porto time.
--   * "hour": about an hour before it starts (between 65 and 15 minutes before), when check-in opens.
--
-- Only members with notifications on (public.push_subscriptions), only for published events,
-- each reminder once. A job every 10 minutes calls the send-tag-reminders edge function with
-- {"event_reminders": true}; the function asks public.due_event_reminder_pushes() who is due,
-- sends, and records each send in public.event_reminder_pushes.
--
-- This file adds rules only. It does not change auth settings, email settings,
-- public.user_roles, is_sync_admin() or any existing RLS policy.

begin;

create table if not exists public.event_reminder_pushes (
  user_id uuid not null references auth.users (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  kind text not null check (kind in ('day', 'hour')),
  sent_at timestamptz not null default now(),
  primary key (user_id, event_id, kind)
);
alter table public.event_reminder_pushes enable row level security;
-- No policies: only the service role reads and writes it.
revoke all on public.event_reminder_pushes from anon, authenticated;

-- When the 24-hour reminder goes out: 24 hours before, moved to 21:00 the evening before when
-- that falls at night in Porto.
create or replace function public.event_day_reminder_at(p_starts_at timestamptz)
returns timestamptz language sql immutable set search_path = public as $$
  select case
           when extract(hour from l) >= 22 then (date_trunc('day', l) + interval '21 hours') at time zone 'Europe/Lisbon'
           when extract(hour from l) < 9   then (date_trunc('day', l) - interval '3 hours') at time zone 'Europe/Lisbon'
           else p_starts_at - interval '24 hours'
         end
    from (select (p_starts_at - interval '24 hours') at time zone 'Europe/Lisbon' as l) x;
$$;

create or replace function public.due_event_reminder_pushes()
returns table (
  user_id uuid, event_id uuid, kind text, title text, starts_at timestamptz,
  starts_label text, day_label text, place text, subscriptions jsonb
)
language sql stable security definer set search_path = public as $$
  with due as (
    select a.user_id, e.id as event_id, e.title, e.starts_at,
           coalesce(nullif(btrim(e.venue_name), ''), nullif(btrim(e.location), '')) as place,
           case
             when e.starts_at > now() + interval '15 minutes'
              and e.starts_at <= now() + interval '65 minutes' then 'hour'
             when e.starts_at > now() + interval '2 hours'
              and now() >= public.event_day_reminder_at(e.starts_at)
              -- Never at night in Porto: a late one waits until 09:00.
              and extract(hour from now() at time zone 'Europe/Lisbon') between 9 and 21 then 'day'
           end as kind
      from attendance a
      join events e on e.id = a.event_id
     where e.review_status = 'approved'
       and e.starts_at > now() + interval '15 minutes'
       and e.starts_at <= now() + interval '36 hours'
  )
  select d.user_id, d.event_id, d.kind, d.title, d.starts_at,
         to_char(d.starts_at at time zone 'Europe/Lisbon', 'HH24:MI'),
         case
           when (d.starts_at at time zone 'Europe/Lisbon')::date = (now() at time zone 'Europe/Lisbon')::date then 'Today'
           when (d.starts_at at time zone 'Europe/Lisbon')::date = (now() at time zone 'Europe/Lisbon')::date + 1 then 'Tomorrow'
           else to_char(d.starts_at at time zone 'Europe/Lisbon', 'FMDay')
         end,
         d.place,
         jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
    from due d
    join push_subscriptions s on s.user_id = d.user_id
   where d.kind is not null
     and not exists (select 1 from event_reminder_pushes r
                      where r.user_id = d.user_id and r.event_id = d.event_id and r.kind = d.kind)
     -- Got the hour reminder already: no late day reminder after it.
     and not (d.kind = 'day' and exists (select 1 from event_reminder_pushes r
                      where r.user_id = d.user_id and r.event_id = d.event_id and r.kind = 'hour'))
   group by d.user_id, d.event_id, d.kind, d.title, d.starts_at, d.place;
$$;
revoke execute on function public.due_event_reminder_pushes() from public, anon, authenticated;
grant execute on function public.due_event_reminder_pushes() to service_role;

-- Every 10 minutes: ask the edge function to send what's due.
create or replace function public.run_event_reminders()
returns bigint language sql security definer set search_path = public as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'sync_project_url') || '/functions/v1/send-tag-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'sync_service_role_key')
    ),
    body := '{"event_reminders": true}'::jsonb,
    timeout_milliseconds := 60000
  );
$$;
revoke execute on function public.run_event_reminders() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('sync-event-reminders')
      where exists (select 1 from cron.job where jobname = 'sync-event-reminders');
    perform cron.schedule('sync-event-reminders', '*/10 * * * *', 'select public.run_event_reminders()');
  end if;
end $$;

commit;
