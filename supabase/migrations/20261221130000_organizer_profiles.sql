-- SYNC: one saved profile per organiser, so "About the host" stays the same from one event to the next.
--
-- organizer_profiles keeps, per organiser (matched with match_key, like event_templates):
--   bio           the "About the host" text last published or saved in /curate → Organisers
--   platform_bio  the organiser's own description as the platform (Meetup, Luma…) last showed it
--
-- When the collector brings in an event (events.source_organizer_bio holds the platform's text):
--   - same platform text as before, or none: the event gets the saved bio;
--   - different platform text: the organiser changed it, so the event gets the new text and a
--     review note asks the curator to check About the host before publishing.
-- Events added by hand get the saved bio only when their bio is blank. A bio rewritten later by
-- the collector or the automatic curator goes back to the saved one; the curator's edits stand.
-- Publishing an event (or editing a published one) saves its bio and platform text to the profile.
-- Organisers typed into Add event are saved too, so they appear in its Organiser list.
--
-- Only the SYNC admin (is_sync_admin()) reads or writes profiles; the collector uses the service role.
-- This file adds rules only. It does not change auth settings, public.user_roles or any existing
-- RLS policy. The collector (scrape-events) must be deployed after this runs, as it writes the new column.

begin;

alter table public.events add column if not exists source_organizer_bio text;

create table if not exists public.organizer_profiles (
  organizer_key text primary key,
  organizer_name text not null check (char_length(btrim(organizer_name)) between 1 and 200),
  bio text check (bio is null or char_length(bio) <= 1500),
  platform_bio text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.organizer_profiles enable row level security;
drop policy if exists "organizer_profiles admin" on public.organizer_profiles;
create policy "organizer_profiles admin" on public.organizer_profiles
  for all using (public.is_sync_admin()) with check (public.is_sync_admin());
grant select, insert, update, delete on public.organizer_profiles to authenticated;

-- Profiles are keyed by the organiser's name, whatever the spelling or punctuation.
create or replace function public.organizer_profiles_key()
returns trigger language plpgsql set search_path = public as $$
begin
  new.organizer_key := public.match_key(new.organizer_name);
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists organizer_profiles_key on public.organizer_profiles;
create trigger organizer_profiles_key before insert or update on public.organizer_profiles
  for each row execute function public.organizer_profiles_key();

-- 1. A collected or added event gets the organiser's saved bio, unless the platform's text changed.
create or replace function public.apply_organizer_profile()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  p public.organizer_profiles;
  platform text := nullif(btrim(coalesce(new.source_organizer_bio, '')), '');
  flag constant text := 'Organiser''s description changed on the platform; check About the host';
begin
  if coalesce(btrim(new.organizer_name), '') = '' then
    return new;
  end if;
  select * into p from public.organizer_profiles where organizer_key = public.match_key(new.organizer_name);
  if not found then
    return new;
  end if;

  if tg_op = 'UPDATE' and new.source_organizer_bio is not distinct from old.source_organizer_bio then
    -- The collector or the automatic curator (no signed-in user) rewrote the bio from the page:
    -- keep the saved one, unless the event is already flagged for a changed description.
    -- The curator's own edits in /curate (signed in) always stand.
    if auth.uid() is null
       and new.organizer_bio is distinct from old.organizer_bio
       and p.bio is not null
       and position(flag in coalesce(old.review_note, '')) = 0 then
      new.organizer_bio := p.bio;
    end if;
    return new;
  end if;

  if platform is null then
    -- Added by hand or no description on the platform: fill a blank bio only.
    if nullif(btrim(coalesce(new.organizer_bio, '')), '') is null and p.bio is not null then
      new.organizer_bio := p.bio;
    end if;
  elsif p.platform_bio is not null and public.match_key(platform) <> public.match_key(p.platform_bio) then
    new.organizer_bio := left(platform, 1500);
    if position(flag in coalesce(new.review_note, '')) = 0 then
      new.review_note := left(concat_ws(' · ', nullif(new.review_note, ''), flag), 300);
    end if;
  elsif p.bio is not null then
    new.organizer_bio := p.bio;
  end if;
  return new;
end;
$$;
drop trigger if exists events_apply_organizer_profile on public.events;
create trigger events_apply_organizer_profile before insert or update on public.events
  for each row execute function public.apply_organizer_profile();

-- 2. Publishing an event, or editing a published one, saves its bio and platform text.
create or replace function public.save_organizer_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.review_status <> 'approved' or coalesce(btrim(new.organizer_name), '') = '' then
    return null;
  end if;
  if tg_op = 'UPDATE'
     and old.review_status = 'approved'
     and new.organizer_bio is not distinct from old.organizer_bio
     and new.source_organizer_bio is not distinct from old.source_organizer_bio
     and new.organizer_name is not distinct from old.organizer_name then
    return null;
  end if;
  insert into public.organizer_profiles as t (organizer_key, organizer_name, bio, platform_bio)
  values (
    public.match_key(new.organizer_name), btrim(new.organizer_name),
    nullif(btrim(coalesce(new.organizer_bio, '')), ''),
    nullif(btrim(coalesce(new.source_organizer_bio, '')), '')
  )
  on conflict (organizer_key) do update set
    organizer_name = excluded.organizer_name,
    bio = coalesce(excluded.bio, t.bio),
    platform_bio = coalesce(excluded.platform_bio, t.platform_bio);
  return null;
end;
$$;
drop trigger if exists events_save_organizer_profile on public.events;
create trigger events_save_organizer_profile after insert or update on public.events
  for each row execute function public.save_organizer_profile();

-- 3. Start with every organiser already on SYNC: the latest published bio for each.
insert into public.organizer_profiles (organizer_key, organizer_name, bio)
select distinct on (public.match_key(e.organizer_name))
  public.match_key(e.organizer_name), btrim(e.organizer_name), nullif(btrim(coalesce(e.organizer_bio, '')), '')
from public.events e
where e.review_status = 'approved' and coalesce(btrim(e.organizer_name), '') <> ''
order by public.match_key(e.organizer_name), (nullif(btrim(coalesce(e.organizer_bio, '')), '') is null), e.reviewed_at desc nulls last
on conflict (organizer_key) do nothing;

commit;
