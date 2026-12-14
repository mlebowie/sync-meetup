-- SYNC: a late window for one event, Dec 2026.
--
-- Some people at an event never registered or checked in on the day. An admin can give the event a
-- late window (events.late_window_until). Until that time:
--   * check-in through the event's link or QR code stays open (check_in, checkin_event), so they
--     register and confirm they attended in one step, as on the day;
--   * members who registered but never confirmed can still press "I made it" (confirm_attendance);
--   * tagging, and so connections, stays open (signals_validate, get_taggable_attendees, and the
--     home-screen card my_events_to_tag).
-- Each window ends at the later of its usual end and late_window_until, so the window can only be
-- lengthened. Events without a late window behave exactly as before. Tag reminder emails keep their
-- usual 72 hours. No RLS policy, auth setting or other table changes.

begin;

alter table public.events add column if not exists late_window_until timestamptz;

-- When check-in closes: 60 minutes after the end, or the late window if that is later.
create or replace function public.event_checkin_closes_at(p_starts_at timestamptz, p_ends_at timestamptz, p_late timestamptz)
returns timestamptz language sql immutable as $$
  select greatest(public.checkin_closes_at(p_starts_at, p_ends_at), coalesce(p_late, '-infinity'::timestamptz));
$$;

-- When tagging closes: 72 hours after the end, or the late window if that is later.
create or replace function public.event_tagging_closes_at(p_starts_at timestamptz, p_ends_at timestamptz, p_late timestamptz)
returns timestamptz language sql immutable as $$
  select greatest(public.event_effective_end(p_starts_at, p_ends_at) + interval '72 hours',
                  coalesce(p_late, '-infinity'::timestamptz));
$$;

-- Check-in landing page.
create or replace function public.checkin_event(p_code text)
returns table (
  event_id uuid,
  title text,
  starts_at timestamptz,
  ends_at timestamptz,
  venue_name text,
  location text,
  organizer_name text,
  image_url text,
  opens_at timestamptz,
  closes_at timestamptz,
  is_open boolean,
  checked_in_count integer,
  me_checked_in boolean
)
language sql stable security definer set search_path = public as $$
  select e.id, e.title, e.starts_at, e.ends_at, e.venue_name, e.location, e.organizer_name, e.image_url,
         checkin_opens_at(e.starts_at),
         event_checkin_closes_at(e.starts_at, e.ends_at, e.late_window_until),
         now() between checkin_opens_at(e.starts_at) and event_checkin_closes_at(e.starts_at, e.ends_at, e.late_window_until),
         (select count(*)::int from attendance a where a.event_id = e.id and a.confirmed_at is not null),
         exists (select 1 from attendance a
                  where a.event_id = e.id and a.user_id = auth.uid() and a.confirmed_at is not null)
    from events e
   where e.checkin_code = lower(p_code);
$$;

revoke execute on function public.checkin_event(text) from public;
grant execute on function public.checkin_event(text) to anon, authenticated;

-- Check in: register and confirm in one step.
create or replace function public.check_in(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_event events%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in to check in'; end if;
  select * into v_event from events where checkin_code = lower(p_code);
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

revoke execute on function public.check_in(text) from public, anon;
grant execute on function public.check_in(text) to authenticated;

-- "I made it" for members who registered.
create or replace function public.confirm_attendance(p_event_id uuid)
returns void language plpgsql security definer set search_path = public as $$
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
     set confirmed_at = coalesce(confirmed_at, now())
   where event_id = p_event_id and user_id = auth.uid();

  if not found then raise exception 'You did not register for this event'; end if;
end $$;

revoke execute on function public.confirm_attendance(uuid) from public, anon;
grant execute on function public.confirm_attendance(uuid) to authenticated;

-- Tagging rules.
create or replace function public.signals_validate()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_starts timestamptz; v_close timestamptz;
begin
  -- Admin test account skips every check below.
  if public.is_sync_admin() then return new; end if;

  select starts_at, event_tagging_closes_at(starts_at, ends_at, late_window_until) into v_starts, v_close
    from events where id = new.event_id;
  if v_close is null then raise exception 'Event not found'; end if;
  if now() < checkin_opens_at(v_starts) then raise exception 'Tagging opens when the event starts'; end if;
  if now() > v_close then raise exception 'Tagging for this event has closed'; end if;

  if not exists (select 1 from attendance
                  where event_id = new.event_id and user_id = new.tagger_id
                    and confirmed_at is not null) then
    raise exception 'Confirm you attended before tagging';
  end if;

  if not exists (select 1 from attendance
                  where event_id = new.event_id and user_id = new.tagged_id
                    and confirmed_at is not null) then
    raise exception 'That person has not confirmed attending this event';
  end if;

  return new;
end $$;

create or replace function public.get_taggable_attendees(p_event_id uuid)
returns table (user_id uuid, first_name text, avatar_url text, already_tagged boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.first_name, p.photo,
         exists (select 1 from signals s
                  where s.tagger_id = auth.uid() and s.tagged_id = p.id and s.event_id = p_event_id)
    from events e
    join attendance a on a.event_id = e.id
    join profiles p   on p.id = a.user_id
   where e.id = p_event_id
     and a.user_id <> auth.uid()
     and (
       -- Admin: every attendee, any time, confirmed or not.
       public.is_sync_admin()
       or (
         a.confirmed_at is not null
         and now() between checkin_opens_at(e.starts_at)
                       and event_tagging_closes_at(e.starts_at, e.ends_at, e.late_window_until)
         and exists (select 1 from attendance me
                      where me.event_id = e.id and me.user_id = auth.uid()
                        and me.confirmed_at is not null)
       )
     )
   order by p.first_name;
$$;

revoke execute on function public.get_taggable_attendees(uuid) from public, anon;
grant execute on function public.get_taggable_attendees(uuid) to authenticated;

-- Home-screen card: events waiting for me to confirm or tag.
create or replace function public.my_events_to_tag()
returns table (event_id uuid, end_time timestamptz, confirmed boolean, closes_at timestamptz)
language sql stable security definer set search_path = public as $$
  select e.id,
         event_effective_end(e.starts_at, e.ends_at),
         a.confirmed_at is not null,
         event_tagging_closes_at(e.starts_at, e.ends_at, e.late_window_until)
    from attendance a
    join events e on e.id = a.event_id
   where a.user_id = auth.uid()
     and now() between event_effective_end(e.starts_at, e.ends_at)
                   and event_tagging_closes_at(e.starts_at, e.ends_at, e.late_window_until)
   order by 2 desc;
$$;

revoke execute on function public.my_events_to_tag() from public, anon;
grant execute on function public.my_events_to_tag() to authenticated;

commit;
