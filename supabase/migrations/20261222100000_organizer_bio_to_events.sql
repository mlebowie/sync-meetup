-- Saving an organiser's description under /curate -> Organisers also updates "About the host"
-- on their upcoming events, waiting ones included.
-- Left alone: past and hidden events, events flagged because the platform's description changed
-- (the curator picks the text there), and everything when the description is cleared.
create or replace function public.organizer_bio_to_events()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- A profile saved by an event's own edit (events_save_organizer_profile) stays with that event.
  if pg_trigger_depth() > 1 or nullif(btrim(coalesce(new.bio, '')), '') is null then
    return null;
  end if;
  if tg_op = 'UPDATE' and new.bio is not distinct from old.bio then
    return null;
  end if;
  update public.events e
  set organizer_bio = new.bio
  where public.match_key(e.organizer_name) = new.organizer_key
    and e.starts_at > now()
    and e.review_status in ('approved', 'pending')
    and e.organizer_bio is distinct from new.bio
    and position('Organiser''s description changed on the platform' in coalesce(e.review_note, '')) = 0;
  return null;
end;
$$;

revoke execute on function public.organizer_bio_to_events() from public, anon, authenticated;

drop trigger if exists organizer_bio_to_events on public.organizer_profiles;
create trigger organizer_bio_to_events
  after insert or update of bio on public.organizer_profiles
  for each row execute function public.organizer_bio_to_events();
