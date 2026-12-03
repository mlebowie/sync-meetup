-- SYNC: post-event connection rules (adapted from post_event_connections.sql).
--
-- Adapted to the live schema (checked 2026-11-30):
--   events.start_time / end_time  -> events.starts_at / ends_at
--   users (first_name, avatar_url) -> profiles (first_name, photo)
--   attendance, signals, connections did not exist, so they are created here instead of altered.
--   There were no existing policies on them, so nothing here conflicts with an existing policy.
--
-- Rules:
--   * An event with no end time counts as ending 3 hours after it starts. This is worked out by
--     public.event_effective_end() and NOT written into events.ends_at, because the curate page and
--     the auto-curator treat ends_at as a real, published end time (197 of 217 events have none).
--   * Tagging opens when the event ends and closes 72 hours later.
--   * Only members who confirmed "I made it" can tag, and only other confirmed attendees.
--   * Signals are private: you see the ones you sent, never the ones you received.
--   * A mutual signal creates exactly one connection per pair (stored with user_a < user_b).
--   * ADMIN (emiliexw@gmail.com) keeps full test access: bypasses the time windows and
--     attendance checks, can see every attendee, signal and connection.
--
-- This file adds rules only. It does not change auth settings, email settings, public.user_roles
-- or any existing RLS policy (it only drops/recreates the policies it names itself).
-- public.is_sync_admin() is used as already defined by 20261201120000_feedback_table.sql (live).

begin;

-- ─────────────────────────────────────────────────────────────
-- 1. Event end time (effective, not stored)
-- ─────────────────────────────────────────────────────────────
create or replace function public.event_effective_end(p_starts_at timestamptz, p_ends_at timestamptz)
returns timestamptz language sql immutable as $$
  select coalesce(p_ends_at, p_starts_at + interval '3 hours');
$$;

-- No current event ends before it starts, so the check is validated straight away.
alter table public.events drop constraint if exists events_end_after_start;
alter table public.events
  add constraint events_end_after_start check (ends_at is null or ends_at >= starts_at);

-- ─────────────────────────────────────────────────────────────
-- 2. Attendance: one row per member per event, confirmed after the event
-- ─────────────────────────────────────────────────────────────
create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,                      -- null = registered, not yet confirmed
  unique (user_id, event_id)
);

create index if not exists attendance_event_idx on public.attendance (event_id);

alter table public.attendance enable row level security;

-- Members register and unregister themselves and see only their own rows.
-- Confirming goes through confirm_attendance(), so there is no update policy.
drop policy if exists "Members see own attendance" on public.attendance;
create policy "Members see own attendance" on public.attendance
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "Members register themselves" on public.attendance;
create policy "Members register themselves" on public.attendance
  for insert to authenticated with check (user_id = auth.uid() and confirmed_at is null);

drop policy if exists "Members unregister themselves" on public.attendance;
create policy "Members unregister themselves" on public.attendance
  for delete to authenticated using (user_id = auth.uid() and confirmed_at is null);

grant select, insert, delete on public.attendance to authenticated;

create or replace function public.confirm_attendance(p_event_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_end timestamptz;
begin
  select event_effective_end(starts_at, ends_at) into v_end from events where id = p_event_id;
  if v_end is null then raise exception 'Event not found'; end if;
  if not public.is_sync_admin() then
    if now() < v_end then raise exception 'This event has not ended yet'; end if;
    if now() > v_end + interval '72 hours' then raise exception 'The window to confirm has closed'; end if;
  end if;

  update attendance
     set confirmed_at = coalesce(confirmed_at, now())
   where event_id = p_event_id and user_id = auth.uid();

  if not found then raise exception 'You did not register for this event'; end if;
end $$;

revoke execute on function public.confirm_attendance(uuid) from public, anon;
grant execute on function public.confirm_attendance(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 3. Signals (tags): one per pair per event, never yourself
-- ─────────────────────────────────────────────────────────────
create table if not exists public.signals (
  id uuid primary key default gen_random_uuid(),
  tagger_id uuid not null references auth.users (id) on delete cascade,
  tagged_id uuid not null references auth.users (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint signals_unique_per_event unique (tagger_id, tagged_id, event_id),
  constraint signals_not_self check (tagger_id <> tagged_id)
);

create index if not exists signals_reverse_idx on public.signals (tagged_id, tagger_id, event_id);

-- ─────────────────────────────────────────────────────────────
-- 4. Signals only after the event, only between confirmed attendees
-- ─────────────────────────────────────────────────────────────
create or replace function public.signals_validate()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_end timestamptz;
begin
  -- Admin test account skips every check below.
  if public.is_sync_admin() then return new; end if;

  select event_effective_end(starts_at, ends_at) into v_end from events where id = new.event_id;
  if v_end is null then raise exception 'Event not found'; end if;
  if now() < v_end then raise exception 'Tagging opens when the event ends'; end if;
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

drop trigger if exists signals_validate on public.signals;
create trigger signals_validate
  before insert on public.signals
  for each row execute function public.signals_validate();

-- ─────────────────────────────────────────────────────────────
-- 5. Connections: one row per pair, created only by a mutual signal
-- ─────────────────────────────────────────────────────────────
create table if not exists public.connections (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references auth.users (id) on delete cascade,
  user_b uuid not null references auth.users (id) on delete cascade,
  first_event_id uuid references public.events (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint connections_ordered_pair check (user_a < user_b),
  constraint connections_unique_pair unique (user_a, user_b)
);

create index if not exists connections_user_b_idx on public.connections (user_b);

create or replace function public.signals_create_connection()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from signals
              where tagger_id = new.tagged_id
                and tagged_id = new.tagger_id
                and event_id  = new.event_id) then
    insert into connections (user_a, user_b, first_event_id)
    values (least(new.tagger_id, new.tagged_id),
            greatest(new.tagger_id, new.tagged_id),
            new.event_id)
    on conflict (user_a, user_b) do nothing;   -- already connected from an earlier event
  end if;
  return new;
end $$;

drop trigger if exists signals_create_connection on public.signals;
create trigger signals_create_connection
  after insert on public.signals
  for each row execute function public.signals_create_connection();

-- ─────────────────────────────────────────────────────────────
-- 6. Privacy (RLS). Only the policies named here are dropped and recreated.
-- ─────────────────────────────────────────────────────────────
alter table public.signals     enable row level security;
alter table public.connections enable row level security;

drop policy if exists "send own signals"      on public.signals;
drop policy if exists "see signals I sent"    on public.signals;
drop policy if exists "withdraw own signals"  on public.signals;

drop policy if exists "admin reads all signals"     on public.signals;
drop policy if exists "admin reads all connections" on public.connections;

create policy "admin reads all signals" on public.signals
  for select to authenticated using (public.is_sync_admin());

create policy "admin reads all connections" on public.connections
  for select to authenticated using (public.is_sync_admin());

create policy "send own signals" on public.signals
  for insert to authenticated with check (tagger_id = auth.uid());

-- One-sided tags stay invisible to the person tagged.
create policy "see signals I sent" on public.signals
  for select to authenticated using (tagger_id = auth.uid());

create policy "withdraw own signals" on public.signals
  for delete to authenticated using (tagger_id = auth.uid());

grant select, insert, delete on public.signals to authenticated;

drop policy if exists "see my connections" on public.connections;
create policy "see my connections" on public.connections
  for select to authenticated using (auth.uid() in (user_a, user_b));
-- No insert/update policy on connections: only the trigger above creates them.

grant select on public.connections to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 7. Tag screen: the only way to see who else attended
-- ─────────────────────────────────────────────────────────────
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
         and now() between event_effective_end(e.starts_at, e.ends_at)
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

-- ─────────────────────────────────────────────────────────────
-- 8. Home-screen card: events waiting for me to confirm or tag
-- ─────────────────────────────────────────────────────────────
create or replace function public.my_events_to_tag()
returns table (event_id uuid, end_time timestamptz, confirmed boolean, closes_at timestamptz)
language sql stable security definer set search_path = public as $$
  select e.id,
         event_effective_end(e.starts_at, e.ends_at),
         a.confirmed_at is not null,
         event_effective_end(e.starts_at, e.ends_at) + interval '72 hours'
    from attendance a
    join events e on e.id = a.event_id
   where a.user_id = auth.uid()
     and now() between event_effective_end(e.starts_at, e.ends_at)
                   and event_effective_end(e.starts_at, e.ends_at) + interval '72 hours'
   order by 2 desc;
$$;

revoke execute on function public.my_events_to_tag() from public, anon;
grant execute on function public.my_events_to_tag() to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 9. Before an event: how many of MY connections are going (never strangers)
-- ─────────────────────────────────────────────────────────────
create or replace function public.familiar_faces_going(p_event_id uuid)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int
    from attendance a
    join connections c
      on (c.user_a = auth.uid() and c.user_b = a.user_id)
      or (c.user_b = auth.uid() and c.user_a = a.user_id)
   where a.event_id = p_event_id;
$$;

revoke execute on function public.familiar_faces_going(uuid) from public, anon;
grant execute on function public.familiar_faces_going(uuid) to authenticated;

commit;
