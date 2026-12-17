-- SYNC: when a member said yes to the weekly event picks email, kept as a record of consent (GDPR).
--
-- profiles.email_weekly_consent_at is set whenever email_weekly turns on: at sign-up (the email
-- box), from the profile switch or from the home card "Event picks for your week". It is cleared
-- when the member turns the email off, from the profile or the unsubscribe link.
--
-- This file adds rules only. It does not change auth settings, email settings, public.user_roles,
-- is_sync_admin() or any existing RLS policy.

begin;

alter table public.profiles
  add column if not exists email_weekly_consent_at timestamptz;

-- Members already on: the time they ticked the sign-up box.
update public.profiles p
   set email_weekly_consent_at = coalesce(
         (u.raw_user_meta_data ->> 'email_opt_in_at')::timestamptz, p.created_at)
  from auth.users u
 where u.id = p.id
   and p.email_weekly
   and p.email_weekly_consent_at is null;

create or replace function public.profiles_stamp_email_weekly_consent()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.email_weekly and (tg_op = 'INSERT' or not old.email_weekly) then
    new.email_weekly_consent_at := now();
  elsif not new.email_weekly then
    new.email_weekly_consent_at := null;
  end if;
  return new;
end $$;
revoke execute on function public.profiles_stamp_email_weekly_consent() from public, anon, authenticated;

-- Runs after profiles_default_email_weekly (trigger names fire in alphabetical order), so a
-- sign-up opt-in is stamped too.
drop trigger if exists profiles_stamp_email_weekly_consent on public.profiles;
create trigger profiles_stamp_email_weekly_consent
  before insert or update of email_weekly on public.profiles
  for each row execute function public.profiles_stamp_email_weekly_consent();

commit;
