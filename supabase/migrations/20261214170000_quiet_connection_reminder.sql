-- SYNC: two more connection emails, both carrying the first chat's conversation ideas
-- (supabase/functions/_shared/conversationPrompts.ts).
--
--   * "quiet": "Still time to say hello to Ana". Sent to both people in a connection once it is
--     48 hours old, if neither of them has sent a message, so it lands within 3 days of
--     connecting. At most once per person per connection; not sent once the connection is 4 days old.
--   * "no_reply": "Ana is waiting for your reply". Sent to the person who was written to, when the
--     last message in the chat is from the other person and has gone 5 days without a reply.
--     Once per unanswered message; not sent for messages over 8 days old.
--
-- Same rules as the other connection emails (20261213120000_connection_emails.sql): off with the
-- profile switch or the unsubscribe link (profiles.email_reminders), and only between 10:00 and
-- 20:59 Porto time. Sent by the same hourly send-tag-reminders edge function.
--
-- due_connection_emails() also returns the event's category now, for the conversation ideas.

begin;

-- 1. Allow the new kind, once per person per connection.
alter table public.connection_emails drop constraint if exists connection_emails_kind_check;
alter table public.connection_emails
  add constraint connection_emails_kind_check check (kind in ('tagged_back', 'unread', 'quiet', 'no_reply'));
create unique index if not exists connection_emails_quiet_once
  on public.connection_emails (user_id, connection_id) where kind = 'quiet';

-- 2. Who is due one of these emails right now. Same as before, plus "quiet" and event_category.
drop function if exists public.due_connection_emails();
create function public.due_connection_emails()
returns table (
  user_id uuid, email text, first_name text, connection_id uuid, kind text,
  other_id uuid, other_first_name text, event_title text, event_category text, unsubscribe_token uuid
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
  quiet as (
    -- 48 hours in and still no message from either person. Waits a day after a
    -- "tagged_back" email so the two never arrive together.
    select s.*, 'quiet'::text as kind
      from sides s
     where s.created_at between now() - interval '96 hours' and now() - interval '48 hours'
       and not exists (select 1 from messages x where x.room_id = s.room_id)
       and not exists (select 1 from connection_emails e
                        where e.user_id = s.me and e.connection_id = s.connection_id
                          and (e.kind = 'quiet'
                               or (e.kind = 'tagged_back' and e.sent_at > now() - interval '24 hours')))
  ),
  no_reply as (
    -- The latest message in the chat is theirs, 5 days old, and I haven't answered it.
    select s.*, 'no_reply'::text as kind
      from sides s
      join lateral (select x.sender_id, x.created_at from messages x
                     where x.room_id = s.room_id order by x.created_at desc limit 1) last on true
     where last.sender_id = s.other
       and last.created_at between now() - interval '8 days' and now() - interval '5 days'
       and not exists (select 1 from connection_emails e
                        where e.user_id = s.me and e.connection_id = s.connection_id and e.kind = 'no_reply'
                          and e.sent_at > last.created_at)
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
  due as (
    select * from tagged_back
    union all
    -- Never a "tagged_back" and a "quiet" email for the same connection in one run.
    select * from quiet q
     where not exists (select 1 from tagged_back t where t.me = q.me and t.connection_id = q.connection_id)
    union all
    select * from no_reply
    union all
    select * from unread
  )
  select d.me, u.email::text, p.first_name, d.connection_id, d.kind,
         d.other, op.first_name, ev.title, ev.category, p.reminder_unsubscribe_token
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
