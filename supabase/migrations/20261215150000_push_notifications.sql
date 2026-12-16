-- Push notifications (web push) for the after-event "Who did you click with" reminder.
--
-- A member turns them on per device (profile switch). Each device's push subscription is saved
-- here; the hourly send-tag-reminders job sends a push at the same moments as the reminder
-- emails ("first" 2 hours after the event, "last" in the final 16 hours), Porto time 10:00-20:59.
-- Same who-was-there rule as the emails: names only for members who confirmed they went.
--
-- New tables, policies and functions only. No existing RLS policy, auth setting, email setting,
-- user_roles or is_sync_admin() is changed.

begin;

-- 1. One row per device a member turned notifications on for.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://'),
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated;

drop policy if exists "Members read own push subscriptions" on public.push_subscriptions;
create policy "Members read own push subscriptions" on public.push_subscriptions
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "Members add own push subscriptions" on public.push_subscriptions;
create policy "Members add own push subscriptions" on public.push_subscriptions
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "Members update own push subscriptions" on public.push_subscriptions;
create policy "Members update own push subscriptions" on public.push_subscriptions
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "Members remove own push subscriptions" on public.push_subscriptions;
create policy "Members remove own push subscriptions" on public.push_subscriptions
  for delete to authenticated using (user_id = auth.uid());

-- A device that moves to another account (sign out, sign in as someone else) re-registers
-- its endpoint. The unique endpoint would block that insert, so hand it over here instead.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if p_endpoint !~ '^https://' then
    raise exception 'Not a push endpoint' using errcode = '22023';
  end if;
  insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, created_at = now();
end;
$$;
revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

-- 2. What was pushed, so nobody gets the same push twice. Only the service role touches it.
create table if not exists public.tag_reminder_pushes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  kind text not null check (kind in ('first', 'last')),
  sent_at timestamptz not null default now(),
  unique (user_id, event_id, kind)
);
alter table public.tag_reminder_pushes enable row level security;
revoke all on public.tag_reminder_pushes from anon, authenticated;

-- 3. Who is due a push right now, with every device to send it to.
create or replace function public.due_tag_pushes()
returns table (
  user_id uuid, event_id uuid, event_title text, kind text, closes_at timestamptz,
  confirmed boolean, checked_in int, names text[], subscriptions jsonb
)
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
  select d.user_id, d.event_id, d.title, d.kind, d.closes_at, d.confirmed,
         others.n,
         case when d.confirmed then others.names else '{}'::text[] end,
         subs.list
    from due d
    cross join lateral (
      select count(*)::int as n,
             coalesce(array_agg(op.first_name order by op.first_name), '{}') as names
        from attendance oa
        join profiles op on op.id = oa.user_id
       where oa.event_id = d.event_id and oa.user_id <> d.user_id
         and oa.confirmed_at is not null and coalesce(trim(op.first_name), '') <> ''
    ) others
    cross join lateral (
      select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)) as list
        from push_subscriptions s where s.user_id = d.user_id
    ) subs
   where d.kind is not null
     and subs.list is not null
     and now() < d.closes_at - interval '1 hour'
     and extract(hour from now() at time zone 'Europe/Lisbon') between 10 and 20
     and not exists (select 1 from signals s where s.tagger_id = d.user_id and s.event_id = d.event_id)
     and not exists (select 1 from tag_reminder_pushes r
                      where r.user_id = d.user_id and r.event_id = d.event_id and r.kind = d.kind)
   order by d.closes_at
   limit 200;
$$;
revoke execute on function public.due_tag_pushes() from public, anon, authenticated;
grant execute on function public.due_tag_pushes() to service_role;

commit;
