-- SYNC: "Our community partners" lists partners even when they have nothing coming up, and
-- picking one shows a host card with their description and where they meet.
--
--   partner_organisers.show_on_home   the partner always has a pill on the home page
--   partner_organisers.neighbourhood  where they meet, typed in /curate → Organisers; when blank
--                                     it is worked out from their published events
--   events.neighbourhood              shown after the venue on the event card ("MXM Art Center · Foz");
--                                     a new event at a venue SYNC knows gets it by itself
--   community_partners()              the only public way to read partners: name, description and
--                                     neighbourhood. Submission links and settings stay admin-only.
--
-- The description comes from organizer_profiles (/curate → Organisers), one text per organiser.
-- This file adds rules only. It does not change auth settings, public.user_roles or any existing
-- RLS policy.

begin;

alter table public.partner_organisers
  add column if not exists show_on_home boolean not null default false,
  add column if not exists neighbourhood text;
alter table public.partner_organisers drop constraint if exists partner_organisers_neighbourhood_length;
alter table public.partner_organisers add constraint partner_organisers_neighbourhood_length
  check (neighbourhood is null or char_length(neighbourhood) <= 80);

alter table public.events add column if not exists neighbourhood text;
alter table public.events drop constraint if exists events_neighbourhood_length;
alter table public.events add constraint events_neighbourhood_length
  check (neighbourhood is null or char_length(neighbourhood) <= 80);

-- An event at a venue SYNC already knows gets that venue's neighbourhood.
create or replace function public.events_fill_neighbourhood()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  known text;
begin
  if coalesce(btrim(new.venue_name), '') = '' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.neighbourhood is not null then
      return new;
    end if;
  elsif new.venue_name is not distinct from old.venue_name
     or new.neighbourhood is distinct from old.neighbourhood then
    -- Same venue, or the curator typed a neighbourhood in this edit: leave it.
    return new;
  end if;
  select e.neighbourhood into known
  from public.events e
  where e.neighbourhood is not null
    and public.match_key(e.venue_name) = public.match_key(new.venue_name)
  order by e.updated_at desc
  limit 1;
  new.neighbourhood := coalesce(known, new.neighbourhood);
  return new;
end;
$$;
revoke execute on function public.events_fill_neighbourhood() from public, anon, authenticated;
drop trigger if exists events_fill_neighbourhood on public.events;
create trigger events_fill_neighbourhood before insert or update of venue_name on public.events
  for each row execute function public.events_fill_neighbourhood();

-- Neighbourhoods of the venues partners have used so far.
update public.events e set neighbourhood = v.area
from (values
  ('MXM Art Center', 'Foz'),
  ('Jam Porto', 'Bonfim'),
  ('Healing House', 'Miragaia'),
  ('Inatel Ramalde', 'Ramalde'),
  ('Jardim do Morro', 'Vila Nova de Gaia'),
  ('Fisga Warehouse', 'Bonfim'),
  ('BH Foz', 'Foz')
) as v(venue, area)
where e.neighbourhood is null and public.match_key(e.venue_name) = public.match_key(v.venue);

-- Can Track Club's events were marked as a partner's by hand; it wasn't in the partner list yet.
insert into public.partner_organisers (name, match)
values ('Can Track Club', 'can[[:space:]]*track[[:space:]]*club')
on conflict (name) do nothing;

update public.partner_organisers set show_on_home = true
where name in (
  'Art Picnic', 'Can Run Club', 'Can Track Club', 'DeHouse', 'Expat Girls Porto', 'Fisga',
  'Founders Running Club', 'Healing House', 'Keep Shining Jewellery', 'Porto AI Week',
  'Porto Yoga Club', 'Unseen Connection'
);
update public.partner_organisers set neighbourhood = 'Various locations'
where name in ('Expat Girls Porto', 'Can Run Club') and neighbourhood is null;

-- Every home page partner has a profile, so its description can be filled in under Organisers.
insert into public.organizer_profiles (organizer_key, organizer_name, bio)
select public.match_key(p.name), p.name, nullif(btrim(coalesce(p.bio, '')), '')
from public.partner_organisers p
where p.show_on_home
on conflict (organizer_key) do nothing;

create or replace function public.community_partners()
returns table (name text, bio text, neighbourhood text)
language sql stable security definer set search_path = public as $$
  select p.name,
         coalesce(nullif(btrim(o.bio), ''), nullif(btrim(p.bio), '')),
         coalesce(nullif(btrim(p.neighbourhood), ''), a.area)
  from public.partner_organisers p
  left join public.organizer_profiles o on o.organizer_key = public.match_key(p.name)
  left join lateral (
    select case when count(distinct e.neighbourhood) > 1 then 'Various locations' else max(e.neighbourhood) end as area
    from public.events e
    where e.review_status = 'approved' and e.neighbourhood is not null
      and not ('unlisted' = any (coalesce(e.tags, '{}')))
      and public.match_key(e.organizer_name) = public.match_key(p.name)
  ) a on true
  where p.show_on_home
  order by p.name;
$$;
revoke execute on function public.community_partners() from public;
grant execute on function public.community_partners() to anon, authenticated;

commit;
