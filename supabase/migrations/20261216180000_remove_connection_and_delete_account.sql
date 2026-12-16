-- SYNC: remove a connection (optionally "don't match us again") and delete an account.
--
-- Remove a connection
--   * public.remove_connection(other, no_rematch) deletes the pair's connection. Its chat room,
--     messages and connection emails go with it (existing ON DELETE CASCADE), and both people's
--     tags of each other are withdrawn, so neither sees the other as a pending tag afterwards.
--     The other person is not told.
--   * With no_rematch, a row in public.match_blocks keeps the two apart from then on, in both
--     directions:
--       - neither can tag the other (signals_respect_match_blocks trigger),
--       - neither appears in the other's tag list, "who's going" faces or "who was there" email
--         (get_taggable_attendees, event_going and due_tag_reminders are re-created below with
--         that one extra condition; everything else in them is copied from the live definitions
--         checked on 2026-12-16),
--       - the admin sees the pair on /curate > Attendance when both are at the same event, so
--         they are never paired at a matched-networking event (admin_match_blocks()).
--   * The member who asked can lift it again (allow_rematch). The other person never sees it.
--
-- Delete an account
--   * public.account_deletion_requests holds one pending request per member: a hash of the
--     emailed link's token and when it expires. Only the delete-account edge function
--     (service role) reads or writes it; members have no access at all.
--   * Deleting the auth user removes every member row through the existing ON DELETE CASCADE
--     foreign keys (profiles, attendance, signals, connections, chats, messages, reminders,
--     push subscriptions, reviews). feedback and event_suggestions keep the text with user_id
--     set to null, as their foreign keys already say. email_log has no foreign key, so the edge
--     function clears the member's rows itself.
--
-- This file adds rules only. It does not change auth settings, email settings, public.user_roles
-- or any existing RLS policy.

begin;

-- ─────────────────────────────────────────────────────────────
-- 1. Don't-match pairs
-- ─────────────────────────────────────────────────────────────
create table if not exists public.match_blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint match_blocks_not_self check (blocker_id <> blocked_id)
);

create index if not exists match_blocks_blocked_idx on public.match_blocks (blocked_id);

alter table public.match_blocks enable row level security;

-- A member sees only the blocks they made (never that someone blocked them).
drop policy if exists "see my match blocks" on public.match_blocks;
create policy "see my match blocks" on public.match_blocks
  for select to authenticated using (blocker_id = auth.uid());
-- No insert/update/delete policies: remove_connection() and allow_rematch() do the writing.

grant select on public.match_blocks to authenticated;

-- True when either of the two has asked not to be matched with the other.
create or replace function public.is_match_blocked(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from match_blocks
                  where (blocker_id = p_a and blocked_id = p_b)
                     or (blocker_id = p_b and blocked_id = p_a));
$$;

revoke execute on function public.is_match_blocked(uuid, uuid) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- 2. Remove a connection
-- ─────────────────────────────────────────────────────────────
create or replace function public.remove_connection(p_other_id uuid, p_no_rematch boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'Sign in to manage your connections'; end if;
  if p_other_id is null or p_other_id = v_me then raise exception 'Choose someone else'; end if;

  -- Chat room, messages and connection emails follow through ON DELETE CASCADE.
  delete from connections
   where user_a = least(v_me, p_other_id) and user_b = greatest(v_me, p_other_id);

  -- Withdraw both people's tags of each other, from every event.
  delete from signals
   where (tagger_id = v_me and tagged_id = p_other_id)
      or (tagger_id = p_other_id and tagged_id = v_me);

  if p_no_rematch then
    insert into match_blocks (blocker_id, blocked_id)
    values (v_me, p_other_id)
    on conflict do nothing;
  end if;
end $$;

revoke execute on function public.remove_connection(uuid, boolean) from public, anon;
grant execute on function public.remove_connection(uuid, boolean) to authenticated;

-- People I asked not to be matched with, with a name and photo for the list.
create or replace function public.my_match_blocks()
returns table (user_id uuid, first_name text, photo text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select b.blocked_id, p.first_name, p.photo, b.created_at
    from match_blocks b
    left join profiles p on p.id = b.blocked_id
   where b.blocker_id = auth.uid()
   order by b.created_at desc;
$$;

revoke execute on function public.my_match_blocks() from public, anon;
grant execute on function public.my_match_blocks() to authenticated;

create or replace function public.allow_rematch(p_other_id uuid)
returns void language sql security definer set search_path = public as $$
  delete from match_blocks where blocker_id = auth.uid() and blocked_id = p_other_id;
$$;

revoke execute on function public.allow_rematch(uuid) from public, anon;
grant execute on function public.allow_rematch(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 3. No tags between a blocked pair (admin included)
-- ─────────────────────────────────────────────────────────────
create or replace function public.signals_respect_match_blocks()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_match_blocked(new.tagger_id, new.tagged_id) then
    raise exception 'You can''t tag this person';
  end if;
  return new;
end $$;

drop trigger if exists signals_respect_match_blocks on public.signals;
create trigger signals_respect_match_blocks
  before insert on public.signals
  for each row execute function public.signals_respect_match_blocks();

-- ─────────────────────────────────────────────────────────────
-- 4. Lists of other people leave out a blocked pair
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
     and not public.is_match_blocked(auth.uid(), a.user_id)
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

-- event_going as of 20261216170000 (attended and crossed-paths counts), plus the block condition.
create or replace function public.event_going(p_event_ids uuid[])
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
       and not public.is_match_blocked(auth.uid(), a.user_id)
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

create or replace function public.due_tag_reminders()
returns table (user_id uuid, email text, first_name text, event_id uuid, event_title text, kind text,
               closes_at timestamptz, unsubscribe_token uuid, confirmed boolean, checked_in integer,
               attendees jsonb)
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
$$;

-- ─────────────────────────────────────────────────────────────
-- 5. Admin: every don't-match pair, for planning matched events
-- ─────────────────────────────────────────────────────────────
create or replace function public.admin_match_blocks()
returns table (blocker_id uuid, blocked_id uuid, blocker_name text, blocked_name text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_sync_admin() then
    raise exception 'Only the SYNC admin can read this' using errcode = '42501';
  end if;
  return query
  select b.blocker_id, b.blocked_id,
         nullif(trim(coalesce(pa.first_name, '') || ' ' || coalesce(pa.last_name, '')), ''),
         nullif(trim(coalesce(pb.first_name, '') || ' ' || coalesce(pb.last_name, '')), ''),
         b.created_at
    from match_blocks b
    left join profiles pa on pa.id = b.blocker_id
    left join profiles pb on pb.id = b.blocked_id
   order by b.created_at desc;
end $$;

revoke execute on function public.admin_match_blocks() from public, anon;
grant execute on function public.admin_match_blocks() to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 6. Account deletion requests (edge function only)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.account_deletion_requests (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token_hash text not null unique,
  requested_at timestamptz not null default now(),
  expires_at timestamptz not null
);

alter table public.account_deletion_requests enable row level security;
-- No policies and no grants: only the service role (the delete-account function) uses it.
revoke all on public.account_deletion_requests from anon, authenticated;

commit;
