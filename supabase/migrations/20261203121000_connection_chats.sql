-- SYNC: 1:1 chat that a mutual connection unlocks.
--
-- A chat room exists only for two connected members: when public.connections gets a new row
-- (created by the mutual-signal trigger), a room is opened for that pair with both as members.
-- Members can only read rooms they belong to and send messages as themselves; nobody else,
-- admins included, can read messages.
--
-- This file adds rules only. It does not change auth settings, email settings,
-- public.user_roles or any existing RLS policy.

begin;

-- ─────────────────────────────────────────────────────────────
-- 1. Tables
-- ─────────────────────────────────────────────────────────────
create table if not exists public.chat_rooms (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null unique references public.connections (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz
);

create table if not exists public.chat_room_members (
  room_id uuid not null references public.chat_rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz,
  primary key (room_id, user_id)
);

create index if not exists chat_room_members_user_idx on public.chat_room_members (user_id);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.chat_rooms (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists messages_room_created_idx on public.messages (room_id, created_at);

-- ─────────────────────────────────────────────────────────────
-- 2. A new connection opens a room for the pair
-- ─────────────────────────────────────────────────────────────
create or replace function public.connections_open_chat_room()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_room uuid;
begin
  insert into chat_rooms (connection_id) values (new.id)
  on conflict (connection_id) do nothing
  returning id into v_room;

  if v_room is not null then
    insert into chat_room_members (room_id, user_id)
    values (v_room, new.user_a), (v_room, new.user_b)
    on conflict do nothing;
  end if;
  return new;
end $$;

drop trigger if exists connections_open_chat_room on public.connections;
create trigger connections_open_chat_room
  after insert on public.connections
  for each row execute function public.connections_open_chat_room();

-- Rooms for any connections that already exist (none today; safe to re-run).
insert into public.chat_rooms (connection_id)
select c.id from public.connections c
on conflict (connection_id) do nothing;

insert into public.chat_room_members (room_id, user_id)
select r.id, u.user_id
  from public.chat_rooms r
  join public.connections c on c.id = r.connection_id
  cross join lateral (values (c.user_a), (c.user_b)) as u (user_id)
on conflict do nothing;

-- Keep the room's last activity for sorting the chat list.
create or replace function public.messages_touch_room()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update chat_rooms set last_message_at = new.created_at where id = new.room_id;
  update chat_room_members set last_read_at = new.created_at
   where room_id = new.room_id and user_id = new.sender_id;
  return new;
end $$;

drop trigger if exists messages_touch_room on public.messages;
create trigger messages_touch_room
  after insert on public.messages
  for each row execute function public.messages_touch_room();

-- ─────────────────────────────────────────────────────────────
-- 3. Privacy (RLS)
-- ─────────────────────────────────────────────────────────────
-- Membership check that policies can use without looking up chat_room_members through its own
-- policy (which would recurse).
create or replace function public.is_chat_member(p_room_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from chat_room_members
                  where room_id = p_room_id and user_id = auth.uid());
$$;

revoke execute on function public.is_chat_member(uuid) from public, anon;
grant execute on function public.is_chat_member(uuid) to authenticated;

alter table public.chat_rooms        enable row level security;
alter table public.chat_room_members enable row level security;
alter table public.messages          enable row level security;

drop policy if exists "see my chat rooms" on public.chat_rooms;
create policy "see my chat rooms" on public.chat_rooms
  for select to authenticated using (public.is_chat_member(id));

drop policy if exists "see members of my chat rooms" on public.chat_room_members;
create policy "see members of my chat rooms" on public.chat_room_members
  for select to authenticated using (public.is_chat_member(room_id));

-- Members may only move their own "read up to" marker.
drop policy if exists "mark my chat as read" on public.chat_room_members;
create policy "mark my chat as read" on public.chat_room_members
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "read messages in my chat rooms" on public.messages;
create policy "read messages in my chat rooms" on public.messages
  for select to authenticated using (public.is_chat_member(room_id));

drop policy if exists "send messages in my chat rooms" on public.messages;
create policy "send messages in my chat rooms" on public.messages
  for insert to authenticated
  with check (sender_id = auth.uid() and public.is_chat_member(room_id));
-- No insert policy on rooms or members: only the connection trigger creates them.
-- No update/delete policy on messages: sent messages stay as sent.

grant select on public.chat_rooms to authenticated;
grant select, update (last_read_at) on public.chat_room_members to authenticated;
grant select, insert on public.messages to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 4. Chat list: my rooms with the other person's name and photo
--    (profiles are only readable by their owner, so this goes through a function)
-- ─────────────────────────────────────────────────────────────
create or replace function public.my_chat_rooms()
returns table (room_id uuid, other_user_id uuid, first_name text, photo text,
               first_event_id uuid, last_message_at timestamptz, unread boolean)
language sql stable security definer set search_path = public as $$
  select r.id, other.user_id, p.first_name, p.photo, c.first_event_id, r.last_message_at,
         r.last_message_at is not null and (me.last_read_at is null or me.last_read_at < r.last_message_at)
    from chat_room_members me
    join chat_rooms r         on r.id = me.room_id
    join connections c        on c.id = r.connection_id
    join chat_room_members other on other.room_id = r.id and other.user_id <> me.user_id
    left join profiles p      on p.id = other.user_id
   where me.user_id = auth.uid()
   order by coalesce(r.last_message_at, r.created_at) desc;
$$;

revoke execute on function public.my_chat_rooms() from public, anon;
grant execute on function public.my_chat_rooms() to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 5. Live updates: new messages reach the open chat (Realtime still applies the RLS above)
-- ─────────────────────────────────────────────────────────────
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;

commit;
