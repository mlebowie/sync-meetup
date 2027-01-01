-- Event photos the people who went can see.
--
--   * event_photos: one row per photo, with its file in the private "event-photos" bucket under
--     <event id>/<member id>/<random name>.jpg.
--   * event_photo_likes: one like per person per photo.
--   * event_photos_for(): the photos of the given events, with who posted them and the likes.
--   * orphan_event_photos(): files no photo uses any more. The hourly send-tag-reminders job deletes them.
--
-- Who sees a photo: the member who posted it, others who confirmed they went to the same event, and
-- the SYNC admin (to remove one if asked). Two people kept apart ("don't match us again") don't see
-- each other's. Before this, photos never left the device they were added on. Adds policies for the
-- new tables and bucket only: no existing policy, auth setting or admin role changes.

begin;

create table if not exists public.event_photos (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  path       text not null unique,
  caption    text check (char_length(caption) between 1 and 100),
  created_at timestamptz not null default now(),
  constraint event_photos_own_folder check (path like event_id::text || '/' || user_id::text || '/%')
);
create index if not exists event_photos_event_idx on public.event_photos (event_id);
create index if not exists event_photos_user_idx on public.event_photos (user_id);

create table if not exists public.event_photo_likes (
  photo_id   uuid not null references public.event_photos (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (photo_id, user_id)
);
create index if not exists event_photo_likes_user_idx on public.event_photo_likes (user_id);

-- Rules, as functions: they read attendance and blocks, which members can't read for others.
create or replace function public.went_to_event(p_event_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from attendance
                  where event_id = p_event_id and user_id = auth.uid() and confirmed_at is not null);
$$;

create or replace function public.can_see_event_photo(p_event_id uuid, p_owner uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    p_owner = auth.uid()
    or is_sync_admin()
    or (went_to_event(p_event_id) and not is_match_blocked(auth.uid(), p_owner)), false);
$$;

-- You went, and have fewer than 10 photos from this event.
create or replace function public.can_add_event_photo(p_event_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select went_to_event(p_event_id)
     and (select count(*) from event_photos where event_id = p_event_id and user_id = auth.uid()) < 10;
$$;

create or replace function public.can_see_photo_id(p_photo_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from event_photos p
                  where p.id = p_photo_id and can_see_event_photo(p.event_id, p.user_id));
$$;

create or replace function public.can_see_event_photo_file(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select split_part(p_path, '/', 2) = auth.uid()::text
      or exists (select 1 from event_photos p
                  where p.path = p_path and can_see_event_photo(p.event_id, p.user_id));
$$;

create or replace function public.can_add_event_photo_file(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select split_part(p_path, '/', 2) = auth.uid()::text
     and exists (select 1 from events e
                  where e.id::text = split_part(p_path, '/', 1) and can_add_event_photo(e.id));
$$;

alter table public.event_photos enable row level security;
alter table public.event_photo_likes enable row level security;
revoke all on public.event_photos, public.event_photo_likes from anon, authenticated;
grant select, insert, delete on public.event_photos, public.event_photo_likes to authenticated;
grant all on public.event_photos, public.event_photo_likes to service_role;

create policy "see photos from events I went to" on public.event_photos
  for select to authenticated using (public.can_see_event_photo(event_id, user_id));
create policy "add photos to events I went to" on public.event_photos
  for insert to authenticated with check (user_id = auth.uid() and public.can_add_event_photo(event_id));
create policy "remove my photos" on public.event_photos
  for delete to authenticated using (user_id = auth.uid() or public.is_sync_admin());

-- Counts come from event_photos_for(); nobody can read who liked what.
create policy "see my likes" on public.event_photo_likes
  for select to authenticated using (user_id = auth.uid());
create policy "like photos I can see" on public.event_photo_likes
  for insert to authenticated with check (user_id = auth.uid() and public.can_see_photo_id(photo_id));
create policy "take back my likes" on public.event_photo_likes
  for delete to authenticated using (user_id = auth.uid());

create or replace function public.event_photos_for(p_event_ids uuid[])
returns table (id uuid, event_id uuid, user_id uuid, first_name text, avatar_url text,
               path text, caption text, likes integer, liked_by_me boolean, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.event_id, p.user_id, pr.first_name, pr.photo, p.path, p.caption,
         (select count(*)::int from event_photo_likes l where l.photo_id = p.id),
         exists (select 1 from event_photo_likes l where l.photo_id = p.id and l.user_id = auth.uid()),
         p.created_at
    from event_photos p
    left join profiles pr on pr.id = p.user_id
   where p.event_id = any (p_event_ids)
     and can_see_event_photo(p.event_id, p.user_id)
   order by p.created_at desc
   limit 500;
$$;

-- Files: a private bucket, JPEG only (the app makes them smaller first), 5MB a file.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-photos', 'event-photos', false, 5242880, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "People who went can open event photos" on storage.objects
  for select to authenticated using (bucket_id = 'event-photos' and public.can_see_event_photo_file(name));
create policy "People who went can add event photos" on storage.objects
  for insert to authenticated with check (bucket_id = 'event-photos' and public.can_add_event_photo_file(name));
create policy "Members can delete their event photos" on storage.objects
  for delete to authenticated using (
    bucket_id = 'event-photos' and (split_part(name, '/', 2) = auth.uid()::text or public.is_sync_admin()));

-- Files to clear away: a day old and in no photo (a deleted account, or an upload that didn't finish).
create or replace function public.orphan_event_photos()
returns table (path text)
language sql stable security definer set search_path = public as $$
  select o.name
    from storage.objects o
   where o.bucket_id = 'event-photos'
     and o.created_at < now() - interval '1 day'
     and not exists (select 1 from event_photos p where p.path = o.name)
   order by o.created_at
   limit 200;
$$;

revoke execute on function public.went_to_event(uuid), public.can_see_event_photo(uuid, uuid),
  public.can_add_event_photo(uuid), public.can_see_photo_id(uuid), public.can_see_event_photo_file(text),
  public.can_add_event_photo_file(text), public.event_photos_for(uuid[]) from public, anon;
grant execute on function public.went_to_event(uuid), public.can_see_event_photo(uuid, uuid),
  public.can_add_event_photo(uuid), public.can_see_photo_id(uuid), public.can_see_event_photo_file(text),
  public.can_add_event_photo_file(text), public.event_photos_for(uuid[]) to authenticated;
revoke execute on function public.orphan_event_photos() from public, anon, authenticated;
grant execute on function public.orphan_event_photos() to service_role;

notify pgrst, 'reload schema';

commit;
