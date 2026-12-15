-- The "Who did you click with" and "Last chance" reminder emails now show who was there.
--
-- Same rule as the app's tag list (get_taggable_attendees) and the privacy policy: a member who
-- confirmed they went sees the first name and photo of the others who confirmed. A member who
-- hasn't confirmed yet only gets the number, and is asked to confirm in the app to see who.
--
-- Only due_tag_reminders() changes: it gains `confirmed`, `checked_in` and `attendees`.
-- No RLS policy, auth setting, email setting, user_roles or is_sync_admin() is touched.

begin;

drop function if exists public.due_tag_reminders();

create function public.due_tag_reminders()
returns table (
  user_id uuid, email text, first_name text, event_id uuid, event_title text,
  kind text, closes_at timestamptz, unsubscribe_token uuid,
  confirmed boolean, checked_in int, attendees jsonb
)
language sql stable security definer set search_path = public as $$
  with open_windows as (
    select a.user_id, e.id as event_id, e.title,
           a.confirmed_at is not null as confirmed,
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
$$;
revoke execute on function public.due_tag_reminders() from public, anon, authenticated;
grant execute on function public.due_tag_reminders() to service_role;

commit;
