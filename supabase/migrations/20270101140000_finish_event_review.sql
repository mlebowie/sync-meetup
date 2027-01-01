-- SYNC: finishing the post-event steps (rate, tag, photo) stops the reminders for that event.
--
-- Reaching the end counts as finished even when steps were skipped. finish_event_review() marks the
-- registration with review_finished_at; from then on no more emails or pushes ask about that event.
-- Tagging itself stays open for its 72 hours (my_events_to_tag is unchanged).
--
-- The two due_ functions are today's live definitions with only that check added.
-- It does not change auth settings, email settings or any existing RLS policy.

begin;

alter table public.attendance add column if not exists review_finished_at timestamptz;

create or replace function public.finish_event_review(p_event_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update attendance a
     set review_finished_at = coalesce(a.review_finished_at, now())
    from events e
   where a.event_id = p_event_id and a.user_id = auth.uid()
     and e.id = a.event_id and e.starts_at <= now();
  if not found then raise exception 'You did not register for this event, or it has not started yet'; end if;
end $$;
revoke execute on function public.finish_event_review(uuid) from public, anon;
grant execute on function public.finish_event_review(uuid) to authenticated;

-- due_tag_reminders (emails): not once the member finished the steps.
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
      join events e on e.id = a.event_id and a.did_not_go_at is null and a.review_finished_at is null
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

-- due_tag_pushes: not once the member finished the steps.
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
      join events e on e.id = a.event_id and a.did_not_go_at is null and a.review_finished_at is null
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

commit;
