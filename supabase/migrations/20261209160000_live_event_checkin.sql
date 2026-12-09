-- SYNC: live check-in at events (QR code or shared link), Dec 2026.
--
-- How it works:
--   * An admin gives an event a check-in code (ensure_checkin_code). The link is /checkin/<code>,
--     printed as a QR code or shared in the organiser's group chat.
--   * Anyone can look up the event behind a code (checkin_event), signed in or not, so the landing
--     page can show it before sign-up.
--   * A signed-in member checks in with check_in(<code>). That registers them and confirms they
--     attended straight away, because scanning the code at the event is the proof.
--   * Check-in is open from 60 minutes before the event starts until 60 minutes after it ends
--     (event_effective_end: no end time = 3 hours after the start). Admin bypasses the window.
--   * Tagging (and so connections) opens from the start of the check-in window for members who are
--     both confirmed, instead of only after the event ends. It still closes 72 hours after the end.
--     Before this file, confirming was only possible after the end, so nothing else changes for
--     members who don't check in live.
--
-- This file adds a column, a constraint and functions, and replaces signals_validate() and
-- get_taggable_attendees() with the same rules plus the earlier opening time. It changes no RLS
-- policy, no auth setting and no other table.

begin;

-- ─────────────────────────────────────────────────────────────
-- 1. Check-in code per event
-- ─────────────────────────────────────────────────────────────
alter table public.events add column if not exists checkin_code text;

alter table public.events drop constraint if exists events_checkin_code_format;
alter table public.events
  add constraint events_checkin_code_format check (checkin_code is null or checkin_code ~ '^[a-z0-9-]{6,40}$');

create unique index if not exists events_checkin_code_key on public.events (checkin_code)
  where checkin_code is not null;

create or replace function public.checkin_opens_at(p_starts_at timestamptz)
returns timestamptz language sql immutable as $$
  select p_starts_at - interval '60 minutes';
$$;

create or replace function public.checkin_closes_at(p_starts_at timestamptz, p_ends_at timestamptz)
returns timestamptz language sql immutable as $$
  select public.event_effective_end(p_starts_at, p_ends_at) + interval '60 minutes';
$$;

-- Admin only: returns the event's code, creating one the first time.
create or replace function public.ensure_checkin_code(p_event_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if not public.is_sync_admin() then raise exception 'Only admins can create check-in codes'; end if;
  select checkin_code into v_code from events where id = p_event_id;
  if not found then raise exception 'Event not found'; end if;
  if v_code is not null then return v_code; end if;
  loop
    v_code := substr(md5(random()::text || clock_timestamp()::text || p_event_id::text), 1, 10);
    begin
      update events set checkin_code = v_code where id = p_event_id;
      return v_code;
    exception when unique_violation then
      -- Another event already has this code: try again.
    end;
  end loop;
end $$;

revoke execute on function public.ensure_checkin_code(uuid) from public, anon;
grant execute on function public.ensure_checkin_code(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 2. Public lookup: what the landing page shows before sign-up
-- ─────────────────────────────────────────────────────────────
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
         checkin_closes_at(e.starts_at, e.ends_at),
         now() between checkin_opens_at(e.starts_at) and checkin_closes_at(e.starts_at, e.ends_at),
         (select count(*)::int from attendance a where a.event_id = e.id and a.confirmed_at is not null),
         exists (select 1 from attendance a
                  where a.event_id = e.id and a.user_id = auth.uid() and a.confirmed_at is not null)
    from events e
   where e.checkin_code = lower(p_code);
$$;

revoke execute on function public.checkin_event(text) from public;
grant execute on function public.checkin_event(text) to anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- 3. Check in: register and confirm in one step
-- ─────────────────────────────────────────────────────────────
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
    if now() > checkin_closes_at(v_event.starts_at, v_event.ends_at) then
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

-- ─────────────────────────────────────────────────────────────
-- 4. Tagging opens at the start of the check-in window (was: at the end)
-- ─────────────────────────────────────────────────────────────
create or replace function public.signals_validate()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_starts timestamptz; v_end timestamptz;
begin
  -- Admin test account skips every check below.
  if public.is_sync_admin() then return new; end if;

  select starts_at, event_effective_end(starts_at, ends_at) into v_starts, v_end
    from events where id = new.event_id;
  if v_end is null then raise exception 'Event not found'; end if;
  if now() < checkin_opens_at(v_starts) then raise exception 'Tagging opens when the event starts'; end if;
  if now() > v_end + interval '72 hours' then raise exception 'Tagging for this event has closed'; end if;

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
                       and event_effective_end(e.starts_at, e.ends_at) + interval '72 hours'
         and exists (select 1 from attendance me
                      where me.event_id = e.id and me.user_id = auth.uid()
                        and me.confirmed_at is not null)
       )
     )
   order by p.first_name;
$$;

revoke execute on function public.get_taggable_attendees(uuid) from public, anon;
grant execute on function public.get_taggable_attendees(uuid) to authenticated;

commit;
