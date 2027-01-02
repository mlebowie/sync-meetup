-- Members can edit their own profile row, but some columns are not theirs to set.
--
-- The app sends the email with every profile save, so these columns are corrected quietly
-- instead of refused: a normal save keeps working, and a made-up value has no effect.
--
--   * email: always the address the member signs in with.
--   * founding_member_no, reminder_unsubscribe_token, resend_synced_at, created_at,
--     checkin_onboarding_at, email_weekly_consent_at: set by the database and the email jobs only.
--
-- Only direct edits by members are corrected. SECURITY DEFINER functions, the service role and
-- the SQL editor run as another role, so they can still change every column.
--
-- Triggers run in name order. "profiles_a_" runs before profiles_founding_no (which gives the
-- number) and profiles_stamp_email_weekly_consent (which dates the consent).

create or replace function public.lock_profile_fields()
returns trigger
language plpgsql
security invoker -- on purpose: current_user has to be the caller's role
set search_path = public
as $$
declare v_email text := nullif(btrim(auth.jwt() ->> 'email'), '');
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.email := coalesce(v_email, '');
    new.founding_member_no := null;
    new.reminder_unsubscribe_token := gen_random_uuid();
    new.resend_synced_at := null;
    new.created_at := now();
    new.checkin_onboarding_at := null;
    new.email_weekly_consent_at := null;
  else
    new.email := coalesce(v_email, old.email);
    new.founding_member_no := old.founding_member_no;
    new.reminder_unsubscribe_token := old.reminder_unsubscribe_token;
    new.resend_synced_at := old.resend_synced_at;
    new.created_at := old.created_at;
    new.checkin_onboarding_at := old.checkin_onboarding_at;
    new.email_weekly_consent_at := old.email_weekly_consent_at;
  end if;
  return new;
end $$;

revoke execute on function public.lock_profile_fields() from public, anon, authenticated;

drop trigger if exists profiles_a_lock_fields on public.profiles;
create trigger profiles_a_lock_fields
  before insert or update on public.profiles
  for each row execute function public.lock_profile_fields();
