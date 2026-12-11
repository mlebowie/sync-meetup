-- SYNC: "Who's going" on event cards, Dec 2026.
--
-- Signed-in members see who has registered for an event on SYNC: first name and photo only, up to
-- 50 people per event (their own registration first, then in the order people registered), plus the
-- total. Only for published (approved) events, private link-only ones included, since anyone who can
-- open the card can register. Guests (not signed in) see nothing.
--
-- attendance keeps its RLS (members read only their own rows) and profiles keep theirs; this
-- function is the only way to read other people's registrations, and returns nothing else about them.

begin;

create or replace function public.event_going(p_event_ids uuid[])
returns table (event_id uuid, user_id uuid, first_name text, photo text, going_count integer)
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
  )
  select event_id, user_id, first_name, photo, going_count from going where rn <= 50;
$$;

revoke execute on function public.event_going(uuid[]) from public, anon;
grant execute on function public.event_going(uuid[]) to authenticated;

commit;
