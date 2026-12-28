-- SYNC: when a conversation goes quiet, also suggest an event this week from the interests both people share.
--
-- shared_interest_events(a, b): published events in the next 7 days in a category both members picked.
--   Internal only. Used by the reminder email and by shared_plan_events() below.
-- shared_plan_events(other): the first two of them, for the chat. Only for your own connections, and it
--   returns event ids only: nobody is told what the other person picked (the privacy policy says
--   connections see a first name and photo). Religion and spirituality are never used, because they are
--   sensitive and a suggestion could give them away.
-- due_connection_emails(): the same as before plus shared_event_title / shared_event_at, and private
--   link-only events are no longer suggested. Who gets an email, and when, is unchanged.
--
-- Does not change auth settings, email settings, public.user_roles, is_sync_admin() or any RLS policy.

begin;

create or replace function public.shared_interest_events(p_a uuid, p_b uuid)
returns table (event_id uuid, title text, starts_at timestamptz)
language sql stable security definer set search_path = public as $$
  with labels(interest_id, label) as (
    -- Interest ids on the profile and the event category each one stands for (src/lib/userProfile.ts).
    values ('social-networking', 'Social networking'), ('sports', 'Sports'), ('dance', 'Dance'),
           ('dining-cooking', 'Dining & cooking'), ('popup-events', 'Pop-up events'),
           ('outdoors', 'Outdoors activities'), ('tech-ai', 'Tech & AI'), ('arts-theatre', 'Arts & culture'),
           ('games', 'Games'), ('health-wellness', 'Health & wellness'),
           ('music-live', 'Music & live events'), ('professional', 'Professional development'),
           ('education', 'Education'), ('languages', 'Languages'),
           ('cultural-exchange', 'Cultural exchange'), ('charity', 'Charity & non-profit')
  ),
  shared as (
    select l.label
      from labels l
      join profiles a on a.id = p_a and l.interest_id = any (a.interests)
      join profiles b on b.id = p_b and l.interest_id = any (b.interests)
  )
  -- One date per event. Not today's (too late to arrange), not sold out, not private, not women-only.
  select distinct on (lower(e.title)) e.id, e.title, e.starts_at
    from events e
    join shared s on s.label = e.category
   where e.review_status = 'approved'
     and (e.starts_at at time zone 'Europe/Lisbon')::date > (now() at time zone 'Europe/Lisbon')::date
     and e.starts_at < now() + interval '7 days'
     and not (coalesce(e.tags, '{}') && array['sold-out', 'unlisted'])
     and not e.women_only
   order by lower(e.title), e.starts_at;
$$;
revoke execute on function public.shared_interest_events(uuid, uuid) from public, anon, authenticated;

create or replace function public.shared_plan_events(p_other_id uuid)
returns table (event_id uuid)
language sql stable security definer set search_path = public as $$
  select s.event_id
    from shared_interest_events(auth.uid(), p_other_id) s
   where exists (select 1 from connections c
                  where (c.user_a = auth.uid() and c.user_b = p_other_id)
                     or (c.user_b = auth.uid() and c.user_a = p_other_id))
   order by s.starts_at
   limit 2;
$$;
revoke execute on function public.shared_plan_events(uuid) from public, anon;
grant execute on function public.shared_plan_events(uuid) to authenticated;

drop function if exists public.due_connection_emails();
create function public.due_connection_emails()
returns table (
  user_id uuid, email text, first_name text, connection_id uuid, kind text,
  other_id uuid, other_first_name text, event_title text, event_category text, unsubscribe_token uuid,
  both_wrote boolean, plan_event_title text, plan_event_at timestamptz,
  shared_event_title text, shared_event_at timestamptz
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
         w.both_wrote, plan.title, plan.starts_at, shared.title, shared.starts_at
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
    -- its category. Not today's (too late to arrange), not sold out, not a
    -- private link-only event, and not women-only, which may not suit both of them.
    left join lateral (
      select e.title, e.starts_at
        from events e
       where w.both_wrote
         and e.review_status = 'approved'
         and e.id <> ev.id
         and (lower(e.title) = lower(ev.title) or e.category = ev.category)
         and (e.starts_at at time zone 'Europe/Lisbon')::date > (now() at time zone 'Europe/Lisbon')::date
         and e.starts_at < now() + interval '7 days'
         and not (coalesce(e.tags, '{}') && array['sold-out', 'unlisted'])
         and not e.women_only
       order by (lower(e.title) = lower(ev.title)) desc, e.starts_at
       limit 1
    ) plan on true
    -- And one from the interests they share, if it isn't the event above.
    left join lateral (
      select s.title, s.starts_at
        from shared_interest_events(d.me, d.other) s
       where w.both_wrote
         and s.event_id is distinct from ev.id
         and (plan.title is null or lower(s.title) <> lower(plan.title))
       order by s.starts_at
       limit 1
    ) shared on true
   where extract(hour from now() at time zone 'Europe/Lisbon') between 10 and 20
     and p.email_reminders
     and u.email is not null
   order by d.kind, d.created_at
   limit 200;
$$;
revoke execute on function public.due_connection_emails() from public, anon, authenticated;
grant execute on function public.due_connection_emails() to service_role;

commit;
