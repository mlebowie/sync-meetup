-- Where a member first came from: the ?ref= value from the link they opened (kept in the browser for
-- 30 days), saved once when their profile is created. Adds one column and one trigger on profiles.
-- Existing policies, auth settings and admin roles are not touched.

begin;

alter table public.profiles
  add column if not exists signup_ref text
  check (signup_ref is null or char_length(signup_ref) between 1 and 100);

-- Set only when the profile is created: later saves keep the original value, whatever they send.
create or replace function public.keep_profiles_signup_ref()
returns trigger language plpgsql set search_path = public as $$
begin
  new.signup_ref := old.signup_ref;
  return new;
end;
$$;

revoke execute on function public.keep_profiles_signup_ref() from public, anon, authenticated;

drop trigger if exists profiles_keep_signup_ref on public.profiles;
create trigger profiles_keep_signup_ref
  before update on public.profiles
  for each row execute function public.keep_profiles_signup_ref();

commit;
