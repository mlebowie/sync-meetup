-- SYNC: "This week in Porto for you", a weekly email with up to 5 events picked for the member.
--
-- Who gets it: it is a promotional email, so it is opt-in (profiles.email_weekly, off by default).
--   * Members who ticked "Email me about ... SYNC" at sign-up (auth metadata email_opt_in_at) start
--     with it on, unless they opted out of marketing emails (profiles.email_opt_out).
--   * New members who tick that box get it on when their profile is created (trigger below).
--   * Everyone can switch it on or off on their profile, or stop it from the link in each email.
--   It is separate from the reminder and connection emails (profiles.email_reminders).
--
-- When: Mondays, from 09:00 Porto time (the hourly send-tag-reminders job picks it up at 09:05; a
-- failed send is retried each hour until 20:59). At most one per member per week.
--
-- What: published events from now until the end of Sunday, in the member's interests first, then the
-- ones most people are going to. One date per event series, nothing the member already registered for.
-- Members with no events to show that week get no email.
--
-- This file adds rules only. It does not change auth settings, email settings, public.user_roles,
-- is_sync_admin() or any existing RLS policy.

begin;

-- 1. The member's choice.
-- email_opt_out (marketing emails) already exists on the live database; added here only where it doesn't.
alter table public.profiles
  add column if not exists email_opt_out boolean default false,
  add column if not exists email_weekly boolean not null default false;

update public.profiles p
   set email_weekly = true
  from auth.users u
 where u.id = p.id
   and u.raw_user_meta_data ->> 'email_opt_in_at' is not null
   and p.email_opt_out is not true;

-- New profiles: on when the member ticked the email box at sign-up.
create or replace function public.profiles_default_email_weekly()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from auth.users u
              where u.id = new.id and u.raw_user_meta_data ->> 'email_opt_in_at' is not null)
     and new.email_opt_out is not true then
    new.email_weekly := true;
  end if;
  return new;
end $$;
revoke execute on function public.profiles_default_email_weekly() from public, anon, authenticated;

drop trigger if exists profiles_default_email_weekly on public.profiles;
create trigger profiles_default_email_weekly
  before insert on public.profiles
  for each row execute function public.profiles_default_email_weekly();

-- 2. What was sent, so nobody gets two in one week. Only the service role touches it.
create table if not exists public.weekly_emails (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  week_start date not null,
  event_ids uuid[] not null default '{}',
  sent_at timestamptz not null default now(),
  unique (user_id, week_start)
);
alter table public.weekly_emails enable row level security;
revoke all on public.weekly_emails from anon, authenticated;
-- No policies: members can't read or write it; the edge function uses the service role.

-- 3. Who is due this week's email right now, with their events.
create or replace function public.due_weekly_emails()
returns table (
  user_id uuid, email text, first_name text, week_start date, unsubscribe_token uuid, events jsonb
)
language sql stable security definer set search_path = public as $$
  with week as (
    select (now() at time zone 'Europe/Lisbon')::date as week_start,
           ((now() at time zone 'Europe/Lisbon')::date + 7)::timestamp at time zone 'Europe/Lisbon' as week_end
  ),
  -- Interest ids on the profile and the event category each one stands for (src/lib/userProfile.ts).
  interest_labels(interest_id, label) as (
    values ('social-networking', 'Social networking'), ('sports', 'Sports'), ('dance', 'Dance'),
           ('dining-cooking', 'Dining & cooking'), ('popup-events', 'Pop-up events'),
           ('outdoors', 'Outdoors activities'), ('tech-ai', 'Tech & AI'), ('arts-theatre', 'Arts & culture'),
           ('games', 'Games'), ('health-wellness', 'Health & wellness'), ('religion', 'Religion'),
           ('spirituality', 'Spirituality'), ('music-live', 'Music & live events'),
           ('professional', 'Professional development'), ('education', 'Education'),
           ('languages', 'Languages'), ('cultural-exchange', 'Cultural exchange'),
           ('charity', 'Charity & non-profit')
  ),
  members as (
    select p.id as user_id, u.email::text as email, p.first_name, p.reminder_unsubscribe_token,
           p.interests, w.week_start
      from profiles p
      join auth.users u on u.id = p.id
      cross join week w
     where p.email_weekly
       and u.email is not null
       and extract(isodow from now() at time zone 'Europe/Lisbon') = 1
       and extract(hour from now() at time zone 'Europe/Lisbon') between 9 and 20
       and not exists (select 1 from weekly_emails s where s.user_id = p.id and s.week_start = w.week_start)
     limit 500
  ),
  -- This week's published events, one date per series (same title), with how many are going.
  week_events as (
    select distinct on (lower(e.title))
           e.id, e.title, e.category, e.starts_at, e.time_label, e.venue_name, e.location, e.price_label,
           e.image_url,
           (select count(*) from attendance a where a.event_id = e.id) as going
      from events e, week w
     where e.review_status = 'approved'
       and e.starts_at >= now()
       and e.starts_at < w.week_end
     order by lower(e.title), e.starts_at
  ),
  ranked as (
    select m.user_id, ev.*,
           exists (select 1 from interest_labels il
                    where il.interest_id = any (m.interests) and il.label = ev.category) as for_you,
           row_number() over (
             partition by m.user_id
             order by exists (select 1 from interest_labels il
                               where il.interest_id = any (m.interests) and il.label = ev.category) desc,
                      ev.going desc, ev.starts_at
           ) as rn
      from members m
      cross join week_events ev
     where not exists (select 1 from attendance a where a.user_id = m.user_id and a.event_id = ev.id)
  )
  select m.user_id, m.email, m.first_name, m.week_start, m.reminder_unsubscribe_token,
         jsonb_agg(jsonb_build_object(
           'id', r.id, 'title', r.title, 'category', r.category, 'starts_at', r.starts_at,
           'time_label', r.time_label, 'place', coalesce(nullif(r.venue_name, ''), nullif(r.location, '')),
           'price_label', r.price_label, 'for_you', r.for_you,
           'image_url', case when r.image_url like 'https://%' then r.image_url end
         ) order by r.starts_at)
    from members m
    join ranked r on r.user_id = m.user_id and r.rn <= 5
   group by m.user_id, m.email, m.first_name, m.week_start, m.reminder_unsubscribe_token;
$$;
revoke execute on function public.due_weekly_emails() from public, anon, authenticated;
grant execute on function public.due_weekly_emails() to service_role;

-- 4. "Stop weekly emails" from the link in the email (no sign-in needed; the token is private).
create or replace function public.unsubscribe_weekly_email(p_token uuid)
returns boolean language sql volatile security definer set search_path = public as $$
  with done as (
    update profiles set email_weekly = false
     where reminder_unsubscribe_token = p_token
    returning 1
  )
  select exists (select 1 from done);
$$;
revoke execute on function public.unsubscribe_weekly_email(uuid) from public;
grant execute on function public.unsubscribe_weekly_email(uuid) to anon, authenticated, service_role;

commit;
