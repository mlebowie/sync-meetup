-- SYNC: "I didn't go" on the first screen of the post-event flow.
--
-- A member who registered but didn't go can say so instead of skipping (which counts as going).
-- decline_attendance() marks their registration with did_not_go_at. From then on:
--   * no more "Who did you click with" reminders for that event (app list, emails, pushes);
--   * the Attendance tab on /curate shows them as "Didn't go".
-- Confirming later (they went after all) clears it.
--
-- The four functions below are today's live definitions with only that check added.
-- This file adds rules only. It does not change auth settings, email settings,
-- public.user_roles, is_sync_admin() or any existing RLS policy.

begin;

alter table public.attendance add column if not exists did_not_go_at timestamptz;

create or replace function public.decline_attendance(p_event_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_starts timestamptz;
begin
  select starts_at into v_starts from events where id = p_event_id;
  if v_starts is null then raise exception 'Event not found'; end if;
  if now() < v_starts then raise exception 'This event has not started yet'; end if;

  update attendance
     set did_not_go_at = coalesce(did_not_go_at, now())
   where event_id = p_event_id and user_id = auth.uid() and confirmed_at is null;

  if not found then
    if exists (select 1 from attendance where event_id = p_event_id and user_id = auth.uid()) then
      raise exception 'You already confirmed you went';
    end if;
    raise exception 'You did not register for this event';
  end if;
end $$;
revoke execute on function public.decline_attendance(uuid) from public, anon;
grant execute on function public.decline_attendance(uuid) to authenticated;

-- Confirming clears an earlier "I didn't go".
CREATE OR REPLACE FUNCTION public.confirm_attendance(p_event_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_end timestamptz; v_close timestamptz;
begin
  select event_effective_end(starts_at, ends_at), event_tagging_closes_at(starts_at, ends_at, late_window_until)
    into v_end, v_close from events where id = p_event_id;
  if v_end is null then raise exception 'Event not found'; end if;
  if not public.is_sync_admin() then
    if now() < v_end then raise exception 'This event has not ended yet'; end if;
    if now() > v_close then raise exception 'The window to confirm has closed'; end if;
  end if;

  update attendance
     set confirmed_at = coalesce(confirmed_at, now()), did_not_go_at = null
   where event_id = p_event_id and user_id = auth.uid();

  if not found then raise exception 'You did not register for this event'; end if;
end $function$;

-- my_events_to_tag: not for members who said they didn't go.
CREATE OR REPLACE FUNCTION public.my_events_to_tag()
 RETURNS TABLE(event_id uuid, end_time timestamp with time zone, confirmed boolean, closes_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select e.id,
         event_effective_end(e.starts_at, e.ends_at),
         a.confirmed_at is not null,
         event_tagging_closes_at(e.starts_at, e.ends_at, e.late_window_until)
    from attendance a
    join events e on e.id = a.event_id and a.did_not_go_at is null
   where a.user_id = auth.uid()
     and now() between event_effective_end(e.starts_at, e.ends_at)
                   and event_tagging_closes_at(e.starts_at, e.ends_at, e.late_window_until)
   order by 2 desc;
$function$;

-- due_tag_reminders: not for members who said they didn't go.
CREATE OR REPLACE FUNCTION public.due_tag_reminders()
 RETURNS TABLE(user_id uuid, email text, first_name text, event_id uuid, event_title text, kind text, closes_at timestamp with time zone, unsubscribe_token uuid, confirmed boolean, checked_in integer, attendees jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with open_windows as (
    select a.user_id, e.id as event_id, e.title,
           a.confirmed_at is not null as confirmed,
           event_effective_end(e.starts_at, e.ends_at) as ended_at,
           event_effective_end(e.starts_at, e.ends_at) + interval '72 hours' as closes_at
      from attendance a
      join events e on e.id = a.event_id and a.did_not_go_at is null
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
         p.reminder_unsubscribe_token,
         d.confirmed,
         others.n,
         case when d.confirmed then others.people else '[]'::jsonb end
    from due d
    join auth.users u on u.id = d.user_id
    join profiles p   on p.id = d.user_id
    cross join lateral (
      select count(*)::int as n,
             coalesce(jsonb_agg(jsonb_build_object(
               'first_name', op.first_name,
               'photo', case when op.photo ~ '^https://' then op.photo end
             ) order by op.first_name), '[]'::jsonb) as people
        from attendance oa
        join profiles op on op.id = oa.user_id
       where oa.event_id = d.event_id
         and oa.user_id <> d.user_id
         and oa.confirmed_at is not null
         and coalesce(trim(op.first_name), '') <> ''
         and not public.is_match_blocked(d.user_id, oa.user_id)
    ) others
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
$function$;

-- due_tag_pushes: not for members who said they didn't go.
CREATE OR REPLACE FUNCTION public.due_tag_pushes()
 RETURNS TABLE(user_id uuid, event_id uuid, event_title text, kind text, closes_at timestamp with time zone, confirmed boolean, checked_in integer, names text[], subscriptions jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with open_windows as (
    select a.user_id, e.id as event_id, e.title,
           a.confirmed_at is not null as confirmed,
           event_effective_end(e.starts_at, e.ends_at) as ended_at,
           event_effective_end(e.starts_at, e.ends_at) + interval '72 hours' as closes_at
      from attendance a
      join events e on e.id = a.event_id and a.did_not_go_at is null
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
  select d.user_id, d.event_id, d.title, d.kind, d.closes_at, d.confirmed,
         others.n,
         case when d.confirmed then others.names else '{}'::text[] end,
         subs.list
    from due d
    cross join lateral (
      select count(*)::int as n,
             coalesce(array_agg(op.first_name order by op.first_name), '{}') as names
        from attendance oa
        join profiles op on op.id = oa.user_id
       where oa.event_id = d.event_id and oa.user_id <> d.user_id
         and oa.confirmed_at is not null and coalesce(trim(op.first_name), '') <> ''
    ) others
    cross join lateral (
      select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) as list
        from push_subscriptions s where s.user_id = d.user_id
    ) subs
   where d.kind is not null
     and subs.list is not null
     and now() < d.closes_at - interval '1 hour'
     and extract(hour from now() at time zone 'Europe/Lisbon') between 10 and 20
     and not exists (select 1 from signals s where s.tagger_id = d.user_id and s.event_id = d.event_id)
     and not exists (select 1 from tag_reminder_pushes r
                      where r.user_id = d.user_id and r.event_id = d.event_id and r.kind = d.kind)
   order by d.closes_at
   limit 200;
$function$;

-- admin_attendance: each attendee also says whether they said they didn't go.
CREATE OR REPLACE FUNCTION public.admin_attendance(p_days_back integer DEFAULT 90)
 RETURNS TABLE(event_id uuid, title text, starts_at timestamp with time zone, organizer_name text, registered integer, turned_up integer, attendees jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_sync_admin() then
    raise exception 'Only the SYNC admin can read attendance' using errcode = '42501';
  end if;

  return query
  select e.id,
         e.title,
         e.starts_at,
         e.organizer_name,
         count(*)::int,
         count(a.confirmed_at)::int,
         jsonb_agg(
           jsonb_build_object(
             'user_id', a.user_id,
             'name', nullif(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
             'photo', p.photo,
             'registered_at', a.created_at,
             'confirmed_at', a.confirmed_at,
             'did_not_go_at', a.did_not_go_at
           )
           order by a.confirmed_at nulls last, p.first_name
         )
  from public.attendance a
  join public.events e on e.id = a.event_id
  left join public.profiles p on p.id = a.user_id
  where e.starts_at >= now() - make_interval(days => greatest(p_days_back, 1))
  group by e.id, e.title, e.starts_at, e.organizer_name
  order by e.starts_at desc;
end;
$function$;

commit;
