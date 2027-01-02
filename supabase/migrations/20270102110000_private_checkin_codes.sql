-- Check-in codes move from public.events to their own table, which nobody reads directly.
-- Codes are only reached through these functions:
--   * ensure_checkin_code: the admin, on the host check-in page.
--   * my_checkins: a member, for events they are confirmed at (the calendar's "Who's here" link).
--   * pending_checkin_onboarding: a member, for the event that brought them in.
--   * checkin_event and check_in: take a code, never give one.
--
-- events.checkin_code stays for now so app tabs that are already open keep working. New codes are
-- no longer written to it. A later migration drops it.

create table if not exists public.event_checkin_codes (
  event_id uuid primary key references public.events (id) on delete cascade,
  code text not null unique check (code ~ '^[a-z0-9-]{6,40}$'),
  created_at timestamptz not null default now()
);

-- No policies on purpose: only the functions below and the service role can read it.
alter table public.event_checkin_codes enable row level security;
revoke all on public.event_checkin_codes from public, anon, authenticated;

insert into public.event_checkin_codes (event_id, code)
select id, checkin_code from public.events where checkin_code is not null
on conflict do nothing;

create or replace function public.ensure_checkin_code(p_event_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if not public.is_sync_admin() then raise exception 'Only admins can create check-in codes'; end if;
  if not exists (select 1 from events where id = p_event_id) then raise exception 'Event not found'; end if;
  loop
    select code into v_code from event_checkin_codes where event_id = p_event_id;
    if found then return v_code; end if;
    -- The first 12 characters of a random uuid. If another event has the code, or another tab
    -- just made one for this event, nothing is inserted and the loop looks again.
    insert into event_checkin_codes (event_id, code)
    values (p_event_id, left(replace(gen_random_uuid()::text, '-', ''), 12))
    on conflict do nothing;
  end loop;
end $$;

create or replace function public.checkin_event(p_code text)
returns table (
  event_id uuid, title text, starts_at timestamptz, ends_at timestamptz, venue_name text, location text,
  organizer_name text, image_url text, opens_at timestamptz, closes_at timestamptz, is_open boolean,
  checked_in_count integer, me_checked_in boolean
)
language sql stable security definer set search_path = public as $$
  select e.id, e.title, e.starts_at, e.ends_at, e.venue_name, e.location, e.organizer_name, e.image_url,
         checkin_opens_at(e.starts_at),
         event_checkin_closes_at(e.starts_at, e.ends_at, e.late_window_until),
         now() between checkin_opens_at(e.starts_at) and event_checkin_closes_at(e.starts_at, e.ends_at, e.late_window_until),
         (select count(*)::int from attendance a where a.event_id = e.id and a.confirmed_at is not null),
         exists (select 1 from attendance a
                  where a.event_id = e.id and a.user_id = auth.uid() and a.confirmed_at is not null)
    from event_checkin_codes c
    join events e on e.id = c.event_id
   where c.code = lower(p_code);
$$;

create or replace function public.check_in(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_event events%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in to check in'; end if;
  select e.* into v_event
    from event_checkin_codes c
    join events e on e.id = c.event_id
   where c.code = lower(p_code);
  if not found then raise exception 'This check-in link is not valid'; end if;

  if not public.is_sync_admin() then
    if now() < checkin_opens_at(v_event.starts_at) then
      raise exception 'Check-in opens an hour before the event starts';
    end if;
    if now() > event_checkin_closes_at(v_event.starts_at, v_event.ends_at, v_event.late_window_until) then
      raise exception 'Check-in for this event has closed';
    end if;
  end if;

  insert into attendance (user_id, event_id, confirmed_at)
  values (auth.uid(), v_event.id, now())
  on conflict (user_id, event_id)
  do update set confirmed_at = coalesce(attendance.confirmed_at, excluded.confirmed_at);

  return v_event.id;
end $$;

create or replace function public.pending_checkin_onboarding()
returns table (
  event_id uuid, checkin_code text, title text, organizer_name text, venue_name text,
  starts_at timestamptz, ended_at timestamptz, tag_until timestamptz, checked_in_count integer
)
language sql stable security definer set search_path = public as $$
  with me as (
    select p.id, p.created_at
      from profiles p
     where p.id = auth.uid()
       and p.checkin_onboarding_at is null
       and p.created_at >= timestamptz '2026-12-21 14:00:00+00'
  ),
  first_checkin as (
    -- The first event they checked in to, if they created their account there
    -- (account made within an hour either side of checking in).
    select a.event_id, a.confirmed_at, c.code
      from attendance a
      join me on me.id = a.user_id
      join event_checkin_codes c on c.event_id = a.event_id
     where a.confirmed_at is not null
     order by a.confirmed_at
     limit 1
  )
  select e.id,
         f.code,
         e.title,
         e.organizer_name,
         e.venue_name,
         e.starts_at,
         event_effective_end(e.starts_at, e.ends_at),
         event_effective_end(e.starts_at, e.ends_at) + interval '72 hours',
         (select count(*)::int from attendance x where x.event_id = e.id and x.confirmed_at is not null)
    from first_checkin f
    join me on true
    join events e on e.id = f.event_id
   where abs(extract(epoch from (me.created_at - f.confirmed_at))) <= 3600
     -- Only once the event is over, and not forever after it.
     and now() >= event_effective_end(e.starts_at, e.ends_at)
     and now() <= event_effective_end(e.starts_at, e.ends_at) + interval '30 days';
$$;

-- The signed-in member's confirmed events that have a code, for the calendar.
create or replace function public.my_checkins(p_event_ids uuid[])
returns table (
  event_id uuid, title text, venue_name text, starts_at timestamptz, ends_at timestamptz,
  late_window_until timestamptz, code text
)
language sql stable security definer set search_path = public as $$
  select e.id, e.title, e.venue_name, e.starts_at, e.ends_at, e.late_window_until, c.code
    from attendance a
    join events e on e.id = a.event_id
    join event_checkin_codes c on c.event_id = e.id
   where a.user_id = auth.uid()
     and a.confirmed_at is not null
     and a.event_id = any (p_event_ids[1:200])
     and (e.review_status = 'approved' or public.is_sync_admin());
$$;

revoke execute on function public.my_checkins(uuid[]) from public, anon;
grant execute on function public.my_checkins(uuid[]) to authenticated;
