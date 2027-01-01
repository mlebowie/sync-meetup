-- Unsubscribing from all emails also stops the Monday email and campaigns.
--
-- unsubscribe_all_emails() set email_opt_out and turned reminders off, but left email_weekly on, and
-- due_weekly_emails() and due_campaign_emails() go by email_weekly alone. So someone who asked for no
-- emails kept getting both.
--
-- Now opting out turns email_weekly off, however the opt-out is set (this function, or by hand in the
-- database). The two lists need no change, and a member who later turns "This week in Porto" back on
-- in their profile gets it again.

create or replace function public.unsubscribe_all_emails(p_token uuid)
returns boolean language sql security definer set search_path = public as $$
  with done as (
    update profiles set email_opt_out = true, email_reminders = false, email_weekly = false
    where reminder_unsubscribe_token = p_token
    returning 1
  )
  select exists (select 1 from done);
$$;

create or replace function public.profiles_opt_out_stops_weekly()
returns trigger language plpgsql set search_path = public as $$
begin
  new.email_weekly := false;
  new.email_weekly_consent_at := null;
  return new;
end;
$$;

drop trigger if exists profiles_opt_out_stops_weekly on public.profiles;
create trigger profiles_opt_out_stops_weekly
  before update of email_opt_out on public.profiles
  for each row
  when (new.email_opt_out and old.email_opt_out is distinct from true)
  execute function public.profiles_opt_out_stops_weekly();

-- Anyone already opted out (none had the weekly email on when this was written).
update public.profiles set email_weekly = false where email_opt_out and email_weekly;
