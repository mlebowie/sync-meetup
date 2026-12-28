-- SYNC: each organiser's picture beside their name in the event details ("Hosted by").
-- Reads the logo (or, without one, the photo) uploaded in /curate → Organisers. Only the name and the
-- picture are returned, and only for organisers that have one; organizer_profiles itself stays admin-only.
-- No policy changes.
begin;

create or replace function public.organizer_avatars()
returns table (name text, avatar_url text)
language sql stable security definer set search_path = public as $$
  with pictures as (
    select organizer_key, organizer_name, coalesce(nullif(btrim(logo_url), ''), nullif(btrim(photo_url), '')) as url
    from public.organizer_profiles
  )
  select organizer_name, url from pictures where url is not null
  union
  -- The other names a partner runs events under (Can Track Club is Can Run Club).
  select other, pictures.url
  from public.partner_organisers p
  join pictures on pictures.organizer_key = public.match_key(p.name) and pictures.url is not null
  cross join lateral unnest(p.other_names) as other;
$$;
revoke execute on function public.organizer_avatars() from public;
grant execute on function public.organizer_avatars() to anon, authenticated;

notify pgrst, 'reload schema';

commit;
