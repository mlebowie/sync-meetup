-- Keep Resend's contact list in step with SYNC's members.
-- The hourly send-tag-reminders run (see supabase/functions/send-tag-reminders/index.ts)
-- adds every member who has finished onboarding, and has not opted out of email,
-- to the Resend segment named in RESEND_SEGMENT_ID ("Beta Testers Dec 2026" by default),
-- then stamps resend_synced_at so each member is sent only once.
begin;

alter table public.profiles add column if not exists resend_synced_at timestamptz;

-- Everyone onboarded so far was added to Resend by hand on 14 Dec 2026.
update public.profiles
   set resend_synced_at = now()
 where onboarded_at is not null
   and resend_synced_at is null;

create or replace function public.due_resend_contacts()
returns table (user_id uuid, email text, first_name text, last_name text)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(p.email, ''), u.email), p.first_name, p.last_name
    from public.profiles p
    join auth.users u on u.id = p.id
   where p.onboarded_at is not null
     and p.resend_synced_at is null
     and coalesce(p.email_opt_out, false) = false
     and coalesce(nullif(p.email, ''), u.email) is not null
   order by p.onboarded_at
   limit 200;
$$;
revoke execute on function public.due_resend_contacts() from public, anon, authenticated;

commit;
