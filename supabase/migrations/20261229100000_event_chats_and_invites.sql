-- SYNC: event group chats shared by everyone registered, and invites that reach the invited person.
--
-- Before this, group chat messages and invites were kept only on the sender's device.
--
-- Group chat
--   * Members registered for a published event read and write its chat; nobody else can, admins
--     included. Cancelling the registration ends access.
--   * It closes 48 hours after the event ends (no end time = 3 hours after the start) and its
--     messages are then deleted by an hourly job.
--   * A pair kept apart by "don't match us again" never see each other's messages.
--
-- Invites
--   * Only between connections, for a published event that hasn't ended, to someone not going yet.
--   * The invited person sees who invited them and gets one push. Registering accepts the invite.
--   * The inviter is told when someone is going. "Not this time" is never shown to the inviter.
--   * An invite can be taken back. Sending it again doesn't send a second push.
--
-- Adds tables, functions and policies of its own. It changes no existing policy, auth setting,
-- email setting or admin role, and leaves one-to-one chats as they are.

begin;

-- ─────────────────────────────────────────────────────────────
-- 1. Group chat
-- ─────────────────────────────────────────────────────────────
create or replace function public.event_chat_closes_at(p_starts_at timestamptz, p_ends_at timestamptz)
returns timestamptz language sql immutable set search_path = public as $$
  select event_effective_end(p_starts_at, p_ends_at) + interval '48 hours';
$$;

create table if not exists public.event_messages (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  sender_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null default 'text' check (kind in ('text', 'meme')),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  -- A meme is one of the app's own pictures, never an address someone typed in.
  constraint event_messages_meme_source check (kind <> 'meme' or body like 'https://images.unsplash.com/%')
);
create index if not exists event_messages_event_idx on public.event_messages (event_id, created_at);
create index if not exists event_messages_sender_idx on public.event_messages (sender_id);

create table if not exists public.event_chat_reads (
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index if not exists event_chat_reads_user_idx on public.event_chat_reads (user_id);

-- I'm registered, the event is published and its chat hasn't closed.
create or replace function public.can_use_event_chat(p_event_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from attendance a
      join events e on e.id = a.event_id
     where a.event_id = p_event_id and a.user_id = auth.uid()
       and e.review_status = 'approved'
       and now() < event_chat_closes_at(e.starts_at, e.ends_at));
$$;
revoke execute on function public.can_use_event_chat(uuid) from public, anon;
grant execute on function public.can_use_event_chat(uuid) to authenticated;

create or replace function public.can_read_event_message(p_event_id uuid, p_sender_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select can_use_event_chat(p_event_id) and not is_match_blocked(auth.uid(), p_sender_id);
$$;
revoke execute on function public.can_read_event_message(uuid, uuid) from public, anon;
grant execute on function public.can_read_event_message(uuid, uuid) to authenticated;

alter table public.event_messages   enable row level security;
alter table public.event_chat_reads enable row level security;
revoke all on public.event_messages, public.event_chat_reads from anon, authenticated;

create policy "read chats of events I'm registered for" on public.event_messages
  for select to authenticated using (public.can_read_event_message(event_id, sender_id));
create policy "write in chats of events I'm registered for" on public.event_messages
  for insert to authenticated with check (sender_id = auth.uid() and public.can_use_event_chat(event_id));
-- The sender and the time are set by the database, so neither can be made up.
grant select on public.event_messages to authenticated;
grant insert (event_id, kind, body) on public.event_messages to authenticated;
-- event_chat_reads has no policies or grants: only the functions below use it.
grant all on public.event_messages, public.event_chat_reads to service_role;

-- My open group chats, for the Messages list.
create or replace function public.my_event_chats()
returns table (event_id uuid, closes_at timestamptz, last_message_at timestamptz, unread boolean)
language sql stable security definer set search_path = public as $$
  select e.id, event_chat_closes_at(e.starts_at, e.ends_at), m.last_at,
         coalesce(m.last_from_others > coalesce(r.last_read_at, '-infinity'::timestamptz), false)
    from attendance a
    join events e on e.id = a.event_id and e.review_status = 'approved'
    left join event_chat_reads r on r.event_id = e.id and r.user_id = a.user_id
    left join lateral (
      select max(x.created_at) as last_at,
             max(x.created_at) filter (where x.sender_id <> a.user_id) as last_from_others
        from event_messages x
       where x.event_id = e.id and not is_match_blocked(a.user_id, x.sender_id)
    ) m on true
   where a.user_id = auth.uid()
     and now() < event_chat_closes_at(e.starts_at, e.ends_at)
   order by m.last_at desc nulls last, e.starts_at;
$$;
revoke execute on function public.my_event_chats() from public, anon;
grant execute on function public.my_event_chats() to authenticated;

-- One chat's newest 500 messages with who wrote them (first name and photo, as in "Who's going").
create or replace function public.event_chat_messages(p_event_id uuid)
returns table (id uuid, sender_id uuid, first_name text, photo text, kind text, body text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select * from (
    select m.id, m.sender_id, p.first_name, p.photo, m.kind, m.body, m.created_at
      from event_messages m
      left join profiles p on p.id = m.sender_id
     where m.event_id = p_event_id and can_read_event_message(m.event_id, m.sender_id)
     order by m.created_at desc, m.id desc
     limit 500
  ) newest
  order by created_at, id;
$$;
revoke execute on function public.event_chat_messages(uuid) from public, anon;
grant execute on function public.event_chat_messages(uuid) to authenticated;

create or replace function public.mark_event_chat_read(p_event_id uuid)
returns void language sql security definer set search_path = public as $$
  insert into event_chat_reads (event_id, user_id, last_read_at)
  select p_event_id, auth.uid(), now() where can_use_event_chat(p_event_id)
  on conflict (event_id, user_id) do update set last_read_at = excluded.last_read_at;
$$;
revoke execute on function public.mark_event_chat_read(uuid) from public, anon;
grant execute on function public.mark_event_chat_read(uuid) to authenticated;

create or replace function public.clear_closed_event_chats()
returns void language sql security definer set search_path = public as $$
  delete from event_messages m using events e
   where e.id = m.event_id and now() >= event_chat_closes_at(e.starts_at, e.ends_at);
  delete from event_chat_reads r using events e
   where e.id = r.event_id and now() >= event_chat_closes_at(e.starts_at, e.ends_at);
$$;
revoke execute on function public.clear_closed_event_chats() from public, anon, authenticated;

select cron.unschedule(jobname) from cron.job where jobname = 'sync-clear-event-chats';
select cron.schedule('sync-clear-event-chats', '35 * * * *', $$select public.clear_closed_event_chats()$$);

-- ─────────────────────────────────────────────────────────────
-- 2. Invites
-- ─────────────────────────────────────────────────────────────
create table if not exists public.event_invites (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  inviter_id uuid not null references auth.users (id) on delete cascade,
  invitee_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (event_id, inviter_id, invitee_id),
  constraint event_invites_not_self check (inviter_id <> invitee_id)
);
create index if not exists event_invites_invitee_idx on public.event_invites (invitee_id, status);
create index if not exists event_invites_inviter_idx on public.event_invites (inviter_id);

alter table public.event_invites enable row level security;
revoke all on public.event_invites from anon, authenticated;
-- Only the invited person can read the row itself (it also delivers the invite live). The inviter
-- goes through my_sent_invites(), which leaves out that someone said "Not this time".
create policy "see invites sent to me" on public.event_invites
  for select to authenticated using (invitee_id = auth.uid());
grant select on public.event_invites to authenticated;
grant all on public.event_invites to service_role;

-- Sends invites. Returns the people it reached; anyone it doesn't apply to is left out.
create or replace function public.send_event_invites(p_event_id uuid, p_user_ids uuid[])
returns setof uuid language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'Sign in to invite people'; end if;
  if not exists (select 1 from events e where e.id = p_event_id and e.review_status = 'approved'
                    and now() < event_effective_end(e.starts_at, e.ends_at)) then
    raise exception 'This event is no longer open';
  end if;

  return query
  insert into event_invites as i (event_id, inviter_id, invitee_id)
  select p_event_id, v_me, u.id
    from (select distinct x as id from unnest(p_user_ids[1:50]) as x) u
    join connections c on c.user_a = least(v_me, u.id) and c.user_b = greatest(v_me, u.id)
   where not is_match_blocked(v_me, u.id)
     and not exists (select 1 from attendance a where a.event_id = p_event_id and a.user_id = u.id)
  on conflict (event_id, inviter_id, invitee_id)
    do update set status = 'pending', responded_at = null where i.status = 'withdrawn'
  returning i.invitee_id;
end $$;
revoke execute on function public.send_event_invites(uuid, uuid[]) from public, anon;
grant execute on function public.send_event_invites(uuid, uuid[]) to authenticated;

create or replace function public.withdraw_event_invites(p_event_id uuid, p_user_ids uuid[])
returns void language sql security definer set search_path = public as $$
  update event_invites set status = 'withdrawn'
   where event_id = p_event_id and inviter_id = auth.uid()
     and invitee_id = any (p_user_ids) and status = 'pending';
$$;
revoke execute on function public.withdraw_event_invites(uuid, uuid[]) from public, anon;
grant execute on function public.withdraw_event_invites(uuid, uuid[]) to authenticated;

-- "Not this time", to everyone who invited me to this event.
create or replace function public.decline_event_invites(p_event_id uuid)
returns void language sql security definer set search_path = public as $$
  update event_invites set status = 'declined', responded_at = now()
   where event_id = p_event_id and invitee_id = auth.uid() and status = 'pending';
$$;
revoke execute on function public.decline_event_invites(uuid) from public, anon;
grant execute on function public.decline_event_invites(uuid) to authenticated;

-- Invites waiting for me.
create or replace function public.my_event_invites()
returns table (event_id uuid, inviter_id uuid, first_name text, photo text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select i.event_id, i.inviter_id, p.first_name, p.photo, i.created_at
    from event_invites i
    join events e on e.id = i.event_id and e.review_status = 'approved'
    left join profiles p on p.id = i.inviter_id
   where i.invitee_id = auth.uid() and i.status = 'pending'
     and now() < event_effective_end(e.starts_at, e.ends_at)
     and not exists (select 1 from attendance a where a.event_id = i.event_id and a.user_id = i.invitee_id)
   order by i.created_at desc;
$$;
revoke execute on function public.my_event_invites() from public, anon;
grant execute on function public.my_event_invites() to authenticated;

-- Who I invited, and who is going because of it.
create or replace function public.my_sent_invites()
returns table (event_id uuid, invitee_id uuid, accepted boolean)
language sql stable security definer set search_path = public as $$
  select i.event_id, i.invitee_id, i.status = 'accepted'
    from event_invites i
    join events e on e.id = i.event_id
   where i.inviter_id = auth.uid() and i.status <> 'withdrawn'
     and now() < event_effective_end(e.starts_at, e.ends_at)
   order by i.created_at;
$$;
revoke execute on function public.my_sent_invites() from public, anon;
grant execute on function public.my_sent_invites() to authenticated;

-- Registering accepts my invites to the event; cancelling takes that back.
create or replace function public.attendance_update_invites()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update event_invites set status = 'accepted', responded_at = now()
     where event_id = new.event_id and invitee_id = new.user_id and status in ('pending', 'declined');
    return new;
  end if;
  update event_invites set status = 'declined', responded_at = now()
   where event_id = old.event_id and invitee_id = old.user_id and status = 'accepted';
  return old;
end $$;
revoke execute on function public.attendance_update_invites() from public, anon, authenticated;
drop trigger if exists attendance_update_invites on public.attendance;
create trigger attendance_update_invites
  after insert or delete on public.attendance
  for each row execute function public.attendance_update_invites();

-- Removing a connection removes the invites between the two.
create or replace function public.connections_clear_invites()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from event_invites
   where (inviter_id = old.user_a and invitee_id = old.user_b)
      or (inviter_id = old.user_b and invitee_id = old.user_a);
  return old;
end $$;
revoke execute on function public.connections_clear_invites() from public, anon, authenticated;
drop trigger if exists connections_clear_invites on public.connections;
create trigger connections_clear_invites
  after delete on public.connections
  for each row execute function public.connections_clear_invites();

-- ─────────────────────────────────────────────────────────────
-- 3. Push: "Ana invited you to …", sent by the send-tag-reminders edge function
-- ─────────────────────────────────────────────────────────────
create or replace function public.invite_push_target(p_invite_id uuid)
returns table (event_id uuid, event_title text, starts_label text, inviter_first_name text, subscriptions jsonb)
language sql stable security definer set search_path = public as $$
  select e.id, e.title, to_char(e.starts_at at time zone 'Europe/Lisbon', 'FMDay FMDD FMMonth, HH24:MI'),
         nullif(btrim(p.first_name), ''),
         jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
    from event_invites i
    join events e on e.id = i.event_id
    join push_subscriptions s on s.user_id = i.invitee_id
    left join profiles p on p.id = i.inviter_id
   where i.id = p_invite_id and i.status = 'pending' and i.created_at > now() - interval '1 hour'
   group by e.id, e.title, e.starts_at, p.first_name;
$$;
revoke execute on function public.invite_push_target(uuid) from public, anon, authenticated;
grant execute on function public.invite_push_target(uuid) to service_role;

create or replace function public.event_invites_request_push()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    perform net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'sync_project_url') || '/functions/v1/send-tag-reminders',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'sync_service_role_key')
      ),
      body := jsonb_build_object('invite_id', new.id),
      timeout_milliseconds := 30000
    );
  exception when others then
    null; -- No pg_net or vault secrets (local database): the invite is saved without a push.
  end;
  return new;
end $$;
revoke execute on function public.event_invites_request_push() from public, anon, authenticated;
drop trigger if exists event_invites_request_push on public.event_invites;
create trigger event_invites_request_push
  after insert on public.event_invites
  for each row execute function public.event_invites_request_push();

-- ─────────────────────────────────────────────────────────────
-- 4. Live updates (the policies above still decide who receives what)
-- ─────────────────────────────────────────────────────────────
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then return; end if;
  foreach t in array array['event_messages', 'event_invites'] loop
    if not exists (select 1 from pg_publication_tables
                    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';

commit;
