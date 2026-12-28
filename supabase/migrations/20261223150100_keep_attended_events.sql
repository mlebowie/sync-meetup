-- Keep attended events for 30 days.
--
-- scrape-events deletes every event that started more than two days ago, and attendance,
-- check-ins, tags and tag reminders are deleted with it (on delete cascade). That cuts the
-- 72-hour tagging window short and stops the post-event tour from ever finding the event.
-- This guard skips deleting an event that anyone RSVP'd to or checked in to until 30 days
-- after it started; the scraper's next run removes it after that. Events nobody attended are
-- deleted exactly as before. While it is in place, a past attended event under 30 days old
-- can't be deleted by hand either.

create or replace function public.keep_recently_attended_events()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.starts_at < now()
     and old.starts_at > now() - interval '30 days'
     and exists (select 1 from attendance a where a.event_id = old.id) then
    return null; -- skip this row; the rest of the delete goes ahead
  end if;
  return old;
end;
$$;

drop trigger if exists keep_recently_attended_events on public.events;
create trigger keep_recently_attended_events
  before delete on public.events
  for each row execute function public.keep_recently_attended_events();
