-- SYNC: two emails that bring members back to their new connections.
--
--   * "tagged_back": "You and Ana tagged each other". Sent to both people in a new connection from
--     30 minutes after it opens, while the chat is still empty (stops once either of them writes).
--     At most once per person per connection, and only within 3 days of the connection.
--   * "unread": "Ana sent you a message". Sent when a message has sat unread for an hour.
--     At most once until the member opens that chat again, and only for messages under 7 days old.
--
-- The email never includes what the message says: chats stay private to the two members.
--
-- Same rules as the tag reminders (20261204120000_tag_reminder_emails.sql): on by default as a
-- service email about connections the member made, off with the profile switch or the
-- unsubscribe link (profiles.email_reminders), and only between 10:00 and 20:59 Porto time.
-- Sent by the same hourly send-tag-reminders edge function.
--
-- This file adds rules only. It does not change auth settings, email settings, public.user_roles,
-- is_sync_admin() or any existing RLS policy.

begin;

-- 1. What was sent. Only the service role touches it.
create table if not exists public.connection_emails (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  connection_id uuid not null references public.connections (id) on delete cascade,
  kind text not null check (kind in ('tagged_back', 'unread')),
  sent_at timestamptz not null default now()
);
create unique index if not exists connection_emails_tagged_back_once
  on public.connection_emails (user_id, connection_id) where kind = 'tagged_back';
create index if not exists connection_emails_lookup
  on public.connection_emails (user_id, connection_id, kind, sent_at);
alter table public.connection_emails enable row level security;
revoke all on public.connection_emails from anon, authenticated;
-- No policies: members can't read or write it; the edge function uses the service role.

-- 2. Who is due one of these emails right now.
create or replace function public.due_connection_emails()
returns table (
  user_id uuid, email text, first_name text, connection_id uuid, kind text,
  other_id uuid, other_first_name text, event_title text, unsubscribe_token uuid
)
language sql stable security definer set search_path = public as $$
  with sides as (
    -- Each connection seen from both people: me, the other person, our chat room.
    select c.id as connection_id, c.created_at, c.first_event_id, r.id as room_id,
           m.user_id as me, m.last_read_at,
           case when m.user_id = c.user_a then c.user_b else c.user_a end as other
      from connections c
      join chat_rooms r        on r.connection_id = c.id
      join chat_room_members m on m.room_id = r.id
  ),
  tagged_back as (
    select s.*, 'tagged_back'::text as kind
      from sides s
     where s.created_at between now() - interval '72 hours' and now() - interval '30 minutes'
       and not exists (select 1 from messages x where x.room_id = s.room_id)
       and not exists (select 1 from connection_emails e
                        where e.user_id = s.me and e.connection_id = s.connection_id and e.kind = 'tagged_back')
  ),
  unread as (
    select s.*, 'unread'::text as kind
      from sides s
     where exists (select 1 from messages x
                    where x.room_id = s.room_id
                      and x.sender_id = s.other
                      and x.created_at > coalesce(s.last_read_at, '-infinity'::timestamptz)
                      and x.created_at between now() - interval '7 days' and now() - interval '1 hour')
       and not exists (select 1 from connection_emails e
                        where e.user_id = s.me and e.connection_id = s.connection_id and e.kind = 'unread'
                          and e.sent_at > coalesce(s.last_read_at, '-infinity'::timestamptz))
  ),
  due as (select * from tagged_back union all select * from unread)
  select d.me, u.email::text, p.first_name, d.connection_id, d.kind,
         d.other, op.first_name, ev.title, p.reminder_unsubscribe_token
    from due d
    join auth.users u    on u.id = d.me
    join profiles p      on p.id = d.me
    left join profiles op on op.id = d.other
    left join events ev  on ev.id = d.first_event_id
   where extract(hour from now() at time zone 'Europe/Lisbon') between 10 and 20
     and p.email_reminders
     and u.email is not null
   order by d.kind, d.created_at
   limit 200;
$$;
revoke execute on function public.due_connection_emails() from public, anon, authenticated;
grant execute on function public.due_connection_emails() to service_role;

commit;
