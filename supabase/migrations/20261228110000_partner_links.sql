-- SYNC: a website and an Instagram handle for each community partner, shown as icons at the bottom of
-- their host card. Both are edited in /curate → Organisers; an empty one has no icon. No policy changes.
begin;

alter table public.partner_organisers
  add column if not exists website_url text
    constraint partner_organisers_website_url_check check (website_url ~* '^https?://[^[:space:]]+$'),
  add column if not exists instagram text
    constraint partner_organisers_instagram_check check (instagram ~ '^[A-Za-z0-9._]{1,30}$');

-- Known links, from the partners' own websites (Founders Running Club: SYNC's partner notes).
update public.partner_organisers p
set website_url = coalesce(p.website_url, v.website_url),
    instagram = coalesce(p.instagram, v.instagram)
from (values
  ('Healing House', 'https://healinghouse.pt', 'healinghouse.pt'),
  ('Expat Girls Porto', 'https://www.expatgirlsporto.com', 'expatgirls.porto'),
  ('Fisga', 'https://www.fisga.space/en', 'fisga.space'),
  ('Unseen Connection', 'https://unseenconnection.com/porto', 'unseenconnection.porto'),
  ('Founders Running Club', null, 'frcporto')
) as v(name, website_url, instagram)
where p.name = v.name;

-- The return type changes, so the function has to be recreated.
drop function if exists public.community_partners();
create function public.community_partners()
returns table (
  name text, bio text, neighbourhood text, other_names text[], logo_url text, photo_url text,
  website_url text, instagram text
)
language sql stable security definer set search_path = public as $$
  select p.name,
         coalesce(nullif(btrim(o.bio), ''), nullif(btrim(p.bio), '')),
         coalesce(nullif(btrim(p.neighbourhood), ''), a.area),
         p.other_names,
         o.logo_url,
         o.photo_url,
         p.website_url,
         p.instagram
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
