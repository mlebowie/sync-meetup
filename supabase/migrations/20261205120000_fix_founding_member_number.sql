-- SYNC: founding member numbers (the first 100 members, to reward beta testing the MVP).
--
-- The column and trigger were added to the live database on 2 December 2026 outside this repo.
-- The trigger function ran as the member signing up, and the profiles RLS policy only lets a
-- member read their own row, so it always saw no numbers, picked 1, and the unique constraint
-- rejected the insert. Since then no new member's profile could be saved.
--
-- This records the column and trigger here and fixes the function:
--   * security definer, so it reads every member's number (it returns only the next number);
--   * an advisory lock, so two members signing up at the same moment don't get the same number.
-- After 100 members the number stays empty.
--
-- It adds no RLS policy and changes no existing one, nor auth settings, user_roles or is_sync_admin().

begin;

alter table public.profiles
  add column if not exists founding_member_no integer,
  add column if not exists email_opt_out boolean;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.profiles'::regclass and contype = 'u'
       and pg_get_constraintdef(oid) = 'UNIQUE (founding_member_no)'
  ) then
    alter table public.profiles add constraint profiles_founding_member_no_key unique (founding_member_no);
  end if;
end $$;

create or replace function public.assign_founding_no()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.founding_member_no is null then
    perform pg_advisory_xact_lock(hashtext('sync.assign_founding_no'));
    select case when coalesce(max(founding_member_no), 0) < 100
                then coalesce(max(founding_member_no), 0) + 1 end
      into new.founding_member_no
      from public.profiles;
  end if;
  return new;
end $$;
revoke execute on function public.assign_founding_no() from public, anon, authenticated;

drop trigger if exists profiles_founding_no on public.profiles;
create trigger profiles_founding_no
  before insert on public.profiles
  for each row execute function public.assign_founding_no();

commit;
