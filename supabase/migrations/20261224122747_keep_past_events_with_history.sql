-- Already applied directly to the live database on 24 December 2026; recorded here so the two histories match.

create function public.keep_events_with_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Past events with Attends, tags or reviews are kept: deleting them cascades to that history.
  if old.starts_at < now() and (
       exists (select 1 from public.attendance a where a.event_id = old.id)
    or exists (select 1 from public.signals s where s.event_id = old.id)
    or exists (select 1 from public.event_reviews r where r.event_id = old.id)
  ) then
    return null;
  end if;
  return old;
end;
$$;

revoke all on function public.keep_events_with_history() from public, anon, authenticated;

create trigger events_keep_history
before delete on public.events
for each row execute function public.keep_events_with_history();

comment on function public.keep_events_with_history() is
  'Skips deletion of past events that have attendance, signals or reviews. To undo: drop trigger events_keep_history on public.events; drop function public.keep_events_with_history();';
