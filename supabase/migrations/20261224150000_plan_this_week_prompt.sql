-- SYNC: when a conversation goes quiet, suggest making plans this week.
--
-- "Ana is waiting for your reply" (no_reply) goes out 5 days after an unanswered message. Its ideas
-- were the first chat's ("great to meet you at ..."), which read oddly once both people have been
-- talking. due_connection_emails() now also returns:
--   * both_wrote: both people have written in the chat, so the email suggests a plan instead;
--   * plan_event_title / plan_event_at: an event in the next 7 days to go to together, if any.
-- Who gets an email, and when, is unchanged.

begin;

drop function if exists public.due_connection_emails();
create function public.due_connection_emails()
returns table (
  user_id uuid, email text, first_name text, connection_id uuid, kind text,
  other_id uuid, other_first_name text, event_title text, event_category text, unsubscribe_token uuid,
  both_wrote boolean, plan_event_title text, plan_event_at timestamptz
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
         d.other, op.first_name, ev.title, ev.category, p.reminder_unsubscribe_token,
         w.both_wrote, plan.title, plan.starts_at
    from due d
    -- They wrote (that's why "no_reply" is due); have I written in this chat too?
    cross join lateral (
      select d.kind = 'no_reply'
             and exists (select 1 from messages x where x.room_id = d.room_id and x.sender_id = d.me) as both_wrote
    ) w
    join auth.users u    on u.id = d.me
    join profiles p      on p.id = d.me
    left join profiles op on op.id = d.other
    left join events ev  on ev.id = d.first_event_id
    -- Something to go to together in the next 7 days: the same event again, or else the soonest in
    -- its category. Not today's (too late to arrange), not sold out,
    -- and not women-only, which may not suit both of them.
    left join lateral (
      select e.title, e.starts_at
        from events e
       where w.both_wrote
         and e.review_status = 'approved'
         and e.id <> ev.id
         and (lower(e.title) = lower(ev.title) or e.category = ev.category)
         and (e.starts_at at time zone 'Europe/Lisbon')::date > (now() at time zone 'Europe/Lisbon')::date
         and e.starts_at < now() + interval '7 days'
         and not ('sold-out' = any (coalesce(e.tags, '{}')))
         and not e.women_only
       order by (lower(e.title) = lower(ev.title)) desc, e.starts_at
       limit 1
    ) plan on true
   where extract(hour from now() at time zone 'Europe/Lisbon') between 10 and 20
     and p.email_reminders
     and u.email is not null
   order by d.kind, d.created_at
   limit 200;
$$;
revoke execute on function public.due_connection_emails() from public, anon, authenticated;
grant execute on function public.due_connection_emails() to service_role;

commit;
