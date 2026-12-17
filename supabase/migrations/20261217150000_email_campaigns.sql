-- SYNC: one-off event emails ("São Silvestre weekend in Porto"), scheduled ahead and sent by the
-- hourly send-tag-reminders job, so nobody has to export member addresses to send them.
--
-- Who gets a campaign: only members with the opt-in weekly email on (profiles.email_weekly), the
-- same consent as "This week in Porto for you". A campaign can narrow that further by interests:
--   interests_any:  the member has at least one of these (null = no condition),
--   interests_none: the member has none of these (null = no condition).
-- Each email carries the same "Stop weekly emails" link, which turns email_weekly off.
--
-- When: from send_at, for 12 hours (so a failed send is retried at the next hourly runs, and a
-- campaign nobody noticed in time never goes out a day late). At most once per member and campaign.
--
-- The html and text may contain {{first_name}} and {{unsubscribe_url}}; the edge function fills
-- them in for each member. Only the service role reads or writes these tables.
--
-- This file adds rules only. It does not change auth settings, email settings, public.user_roles,
-- is_sync_admin() or any existing RLS policy.

begin;

create table if not exists public.email_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  send_at timestamptz not null,
  subject text not null,
  html text not null,
  text text not null,
  interests_any text[],
  interests_none text[],
  created_at timestamptz not null default now()
);
alter table public.email_campaigns enable row level security;
revoke all on public.email_campaigns from anon, authenticated;

create table if not exists public.email_campaign_sends (
  campaign_id uuid not null references public.email_campaigns (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (campaign_id, user_id)
);
alter table public.email_campaign_sends enable row level security;
revoke all on public.email_campaign_sends from anon, authenticated;
-- No policies on either table: members can't read or write them.

create or replace function public.due_campaign_emails()
returns table (
  campaign_id uuid, user_id uuid, email text, first_name text, unsubscribe_token uuid,
  subject text, html text, text text
)
language sql stable security definer set search_path = public as $$
  select c.id, p.id, u.email::text, p.first_name, p.reminder_unsubscribe_token, c.subject, c.html, c.text
    from email_campaigns c
    join profiles p on p.email_weekly
    join auth.users u on u.id = p.id
   where now() >= c.send_at
     and now() < c.send_at + interval '12 hours'
     and u.email is not null
     and (c.interests_any is null or p.interests && c.interests_any)
     and (c.interests_none is null or not (p.interests && c.interests_none))
     and not exists (select 1 from email_campaign_sends s where s.campaign_id = c.id and s.user_id = p.id)
   order by c.send_at
   limit 500;
$$;
revoke execute on function public.due_campaign_emails() from public, anon, authenticated;
grant execute on function public.due_campaign_emails() to service_role;

commit;
