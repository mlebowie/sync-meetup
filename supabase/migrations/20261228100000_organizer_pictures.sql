-- SYNC: a logo and a photo for each organiser, shown on their host card under "Our community partners".
-- Both are uploaded in /curate → Organisers to the existing public event-images bucket (only admins can add files).
-- An empty one is simply left out of the card. No policy changes.
begin;

alter table public.organizer_profiles
  add column if not exists logo_url text,
  add column if not exists photo_url text;

-- The return type changes, so the function has to be recreated.
drop function if exists public.community_partners();
create function public.community_partners()
returns table (name text, bio text, neighbourhood text, other_names text[], logo_url text, photo_url text)
language sql stable security definer set search_path = public as $$
  select p.name,
         coalesce(nullif(btrim(o.bio), ''), nullif(btrim(p.bio), '')),
         coalesce(nullif(btrim(p.neighbourhood), ''), a.area),
         p.other_names,
         o.logo_url,
         o.photo_url
  from public.partner_organisers p
  left join public.organizer_profiles o on o.organizer_key = public.match_key(p.name)
  left join lateral (
    select case when count(distinct e.neighbourhood) > 1 then 'Various locations' else max(e.neighbourhood) end as area
    from public.events e
    where e.review_status = 'approved' and e.neighbourhood is not null
      and not ('unlisted' = any (coalesce(e.tags, '{}')))
      and public.match_key(e.organizer_name) in (
        select public.match_key(n) from unnest(p.other_names || p.name) n
      )
  ) a on true
  where p.show_on_home
  order by p.name;
$$;
revoke execute on function public.community_partners() from public;
grant execute on function public.community_partners() to anon, authenticated;

notify pgrst, 'reload schema';

commit;
