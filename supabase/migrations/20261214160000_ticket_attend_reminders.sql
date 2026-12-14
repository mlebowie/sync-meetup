-- SYNC: a reminder email after a member went to a paid event's ticket site from SYNC but
-- never came back to mark themselves as going ("I'm going"), so they can see who else is going.
--
-- Who gets it: a signed-in member who tapped "Continue to <ticket site>" on a paid event, has no
-- attendance row for that event, and hasn't switched reminder emails off (the same switch and
-- unsubscribe link as the tag reminders).
--
-- When (Porto time, only between 10:00 and 20:59 so nobody is emailed at night):
--   * from 3 hours after the click, which leaves time to come back on their own;
--   * until 1 hour before the event starts.
--   At most once per member and event. Marking themselves as going at any point stops it.
--
-- Sent by the hourly job that already runs send-tag-reminders (public.run_tag_reminders()).
-- This file adds rules only. It does not change auth settings, email settings, public.user_roles,
-- is_sync_admin() or any existing RLS policy.

begin;

-- 1. Who went to a ticket site from SYNC, and when (the latest click counts).
create table if not exists public.ticket_clicks (
  user_id uuid not null references auth.users (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  clicked_at timestamptz not null default now(),
  primary key (user_id, event_id)
);
alter table public.ticket_clicks enable row level security;
revoke all on public.ticket_clicks from anon;
grant select, insert, update, delete on public.ticket_clicks to authenticated;
create policy "Members manage their own ticket clicks" on public.ticket_clicks
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- 2. What was sent, so nobody gets the same reminder twice. Only the service role touches it.
create table if not exists public.ticket_reminder_emails (
  user_id uuid not null references auth.users (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (user_id, event_id)
);
alter table public.ticket_reminder_emails enable row level security;
revoke all on public.ticket_reminder_emails from anon, authenticated;
-- No policies: members can't read or write it; the edge function uses the service role.

-- 3. Who is due a reminder right now.
create or replace function public.due_ticket_reminders()
returns table (
  user_id uuid, email text, first_name text, event_id uuid, event_title text,
  starts_at timestamptz, unsubscribe_token uuid
)
language sql stable security definer set search_path = public as $$
  select c.user_id, u.email::text, p.first_name, e.id, e.title, e.starts_at,
         p.reminder_unsubscribe_token
    from ticket_clicks c
    join events e     on e.id = c.event_id
    join auth.users u on u.id = c.user_id
    join profiles p   on p.id = c.user_id
   where now() >= c.clicked_at + interval '3 hours'
     and now() < e.starts_at - interval '1 hour'
     and extract(hour from now() at time zone 'Europe/Lisbon') between 10 and 20
     and p.email_reminders
     and u.email is not null
     and not exists (select 1 from attendance a where a.user_id = c.user_id and a.event_id = c.event_id)
     and not exists (select 1 from ticket_reminder_emails r
                      where r.user_id = c.user_id and r.event_id = c.event_id)
   order by e.starts_at
   limit 200;
$$;
revoke execute on function public.due_ticket_reminders() from public, anon, authenticated;
grant execute on function public.due_ticket_reminders() to service_role;

commit;
