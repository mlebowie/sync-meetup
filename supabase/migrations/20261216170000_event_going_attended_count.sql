-- SYNC: "Events attended" on member profiles, Dec 2026.
--
-- event_going (20261211150000) now also returns, for each person:
--   attended_count: published events they registered for on SYNC that have already ended;
--   shared_count:   how many of those the signed-in member registered for too ("crossed paths").
-- Same people, same rules (signed-in members only, published events only, first name and photo,
-- up to 50 per event); the only new things it reveals are those two numbers.
--
-- The return type changes, so the function is dropped and created again, with the same grants.

begin;

drop function if exists public.event_going(uuid[]);

create function public.event_going(p_event_ids uuid[])
returns table (event_id uuid, user_id uuid, first_name text, photo text, going_count integer, attended_count integer, shared_count integer)
language sql stable security definer set search_path = public as $$
  with ids as (
    select distinct id from unnest(p_event_ids[1:400]) as id
  ),
  going as (
    select a.event_id, a.user_id, p.first_name, p.photo,
           count(*) over (partition by a.event_id)::int as going_count,
           row_number() over (partition by a.event_id
                              order by (a.user_id = auth.uid()) desc, a.created_at) as rn
      from attendance a
      join ids on ids.id = a.event_id
      join events e on e.id = a.event_id and e.review_status = 'approved'
      left join profiles p on p.id = a.user_id
     where auth.uid() is not null
  ),
  shown as (
    select * from going where rn <= 50
  ),
  attended as (
    select a.user_id,
           count(*)::int as attended_count,
           count(mine.event_id)::int as shared_count
      from attendance a
      join events e on e.id = a.event_id and e.review_status = 'approved'
      left join attendance mine on mine.event_id = a.event_id and mine.user_id = auth.uid()
     where a.user_id in (select distinct user_id from shown)
       and coalesce(e.ends_at, e.starts_at + interval '2 hours') < now()
     group by a.user_id
  )
  select s.event_id, s.user_id, s.first_name, s.photo, s.going_count,
         coalesce(t.attended_count, 0) as attended_count,
         coalesce(t.shared_count, 0) as shared_count
    from shown s
    left join attended t on t.user_id = s.user_id;
$$;

revoke execute on function public.event_going(uuid[]) from public, anon;
grant execute on function public.event_going(uuid[]) to authenticated;

commit;
