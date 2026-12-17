-- SYNC: the Notify tab on /curate. The SYNC admin sends a push notification to chosen members,
-- or to everyone with notifications on.
--
-- admin_send_push() records the send in admin_pushes and asks the send-tag-reminders edge
-- function to deliver it (pg_net with the vault secrets the hourly job uses). The function fills
-- in {first_name} and {member_no} for each member and writes back how many devices took it.
-- Only the admin (is_sync_admin()) can list members, send or read the log.
--
-- This file adds rules only. It does not change auth settings, email settings,
-- public.user_roles or any existing RLS policy.

begin;

create table if not exists public.admin_pushes (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 60),
  body text not null check (char_length(btrim(body)) between 1 and 240),
  url text not null default '/' check (url ~ '^/'),
  -- null: everyone with notifications on.
  recipient_ids uuid[],
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  members int,
  devices int,
  delivered int
);
alter table public.admin_pushes enable row level security;
-- No policies: read and written only through the functions below and the service role.
revoke all on public.admin_pushes from anon, authenticated;

-- 1. Members to pick from: name, founding number and how many devices have notifications on.
create or replace function public.admin_push_members()
returns table (user_id uuid, name text, photo text, founding_member_no int, devices int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_sync_admin() then
    raise exception 'Only the SYNC admin can send notifications' using errcode = '42501';
  end if;
  return query
  select p.id,
         nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
         p.photo,
         p.founding_member_no,
         (select count(*)::int from push_subscriptions s where s.user_id = p.id)
    from profiles p
   where p.onboarded_at is not null
   order by p.founding_member_no nulls last, p.first_name;
end $$;
revoke execute on function public.admin_push_members() from public, anon;
grant execute on function public.admin_push_members() to authenticated;

-- 2. Send: record it and hand it to the edge function.
create or replace function public.admin_send_push(p_title text, p_body text, p_url text default '/', p_user_ids uuid[] default null)
returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_sync_admin() then
    raise exception 'Only the SYNC admin can send notifications' using errcode = '42501';
  end if;
  if p_user_ids is not null and cardinality(p_user_ids) = 0 then
    raise exception 'Choose at least one member';
  end if;
  insert into admin_pushes (title, body, url, recipient_ids)
  values (btrim(p_title), btrim(p_body), coalesce(nullif(btrim(p_url), ''), '/'), p_user_ids)
  returning id into v_id;

  perform net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'sync_project_url') || '/functions/v1/send-tag-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'sync_service_role_key')
    ),
    body := jsonb_build_object('admin_push_id', v_id),
    timeout_milliseconds := 60000
  );
  return v_id;
end $$;
revoke execute on function public.admin_send_push(text, text, text, uuid[]) from public, anon;
grant execute on function public.admin_send_push(text, text, text, uuid[]) to authenticated;

-- 3. The log: the last 20 sends.
create or replace function public.admin_push_log()
returns table (id uuid, title text, body text, url text, recipients int, everyone boolean,
               created_at timestamptz, sent_at timestamptz, members int, devices int, delivered int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_sync_admin() then
    raise exception 'Only the SYNC admin can send notifications' using errcode = '42501';
  end if;
  return query
  select a.id, a.title, a.body, a.url, coalesce(cardinality(a.recipient_ids), 0), a.recipient_ids is null,
         a.created_at, a.sent_at, a.members, a.devices, a.delivered
    from admin_pushes a
   order by a.created_at desc
   limit 20;
end $$;
revoke execute on function public.admin_push_log() from public, anon;
grant execute on function public.admin_push_log() to authenticated;

-- 4. For the edge function: each recipient with their devices and the details to fill in.
create or replace function public.admin_push_targets(p_push_id uuid)
returns table (user_id uuid, first_name text, founding_member_no int, subscriptions jsonb)
language sql stable security definer set search_path = public as $$
  select p.id, nullif(btrim(p.first_name), ''), p.founding_member_no,
         jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
    from admin_pushes a
    join push_subscriptions s on a.recipient_ids is null or s.user_id = any (a.recipient_ids)
    join profiles p on p.id = s.user_id
   where a.id = p_push_id and a.sent_at is null
   group by p.id, p.first_name, p.founding_member_no;
$$;
revoke execute on function public.admin_push_targets(uuid) from public, anon, authenticated;
grant execute on function public.admin_push_targets(uuid) to service_role;

commit;
