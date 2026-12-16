-- Attendance tab on /curate: who registered for each event and who turned up.
-- Read-only, for the SYNC admin only (is_sync_admin()). The attendance table's own
-- policies are unchanged: members still see only their own rows.

create or replace function public.admin_attendance(p_days_back int default 90)
returns table (
  event_id uuid,
  title text,
  starts_at timestamptz,
  organizer_name text,
  registered int,
  turned_up int,
  attendees jsonb
)
language plpgsql
stable
security definer
set search_path = public
as $$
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
             'confirmed_at', a.confirmed_at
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
$$;

revoke all on function public.admin_attendance(int) from public, anon;
grant execute on function public.admin_attendance(int) to authenticated;
