-- SYNC: a website and an Instagram handle for every organiser, shown as icons on the organiser screen,
-- and event photos that stopped loading. No policy changes: organizer_profiles stays admin-only.
begin;

-- 1. Links, edited in /curate → Organisers. A partner's own links (partner_organisers) come first.
alter table public.organizer_profiles
  add column if not exists website_url text
    constraint organizer_profiles_website_url_check check (website_url ~* '^https?://[^[:space:]]+$'),
  add column if not exists instagram text
    constraint organizer_profiles_instagram_check check (instagram ~ '^[A-Za-z0-9._]{1,30}$');

-- From the organisers' own websites and their Meetup, Eventbrite or Luma pages (Dec 2026).
-- Without a website of their own, their page on that platform stands in for it.
update public.organizer_profiles o
set website_url = coalesce(o.website_url, v.website_url),
    instagram = coalesce(o.instagram, v.instagram)
from (values
  ('351 Portuguese Startup Association', 'https://351startups.com', '351startups'),
  ('A Lemonade StandUp Comedy', 'https://www.eventbrite.co.uk/o/a-lemonade-standup-comedy-121271328310', 'alemonadestandup'),
  ('API Portugal', 'https://api.com.pt', 'api.com.pt'),
  ('Casa da Música', 'https://www.casadamusica.com', 'casadamusicaporto'),
  ('Comedy Cachet', 'https://www.eventbrite.pt/o/comedy-cachet-61614119733', null),
  ('Cozy Yoga', 'https://www.cozyyogaporto.com', 'cozy.yoga.porto'),
  ('Dancing Boxes', 'https://www.eventbrite.com/o/dancing-boxes-120997099049', 'itsbrrrandon'),
  ('Furiosa Dance', 'https://www.meetup.com/salsa-bachata-kizomba-in-porto/', 'aleksydasha'),
  ('I don’t hate Mondays', 'https://www.meetup.com/i-don-t-hate-mondays/', null),
  ('Indivisible Porto', 'https://www.meetup.com/indivisible-porto/', 'indivisibleporto'),
  ('Ladies Who Talk', 'https://luma.com/ladies_who_talk', 'ladies_who_talk'),
  ('Leadership and Public Speaking', 'https://www.meetup.com/leadership-and-public-speaking/', null),
  ('LOOK.Sharp Cafe Porto', 'https://www.look-sharp.net', 'looksharp.design'),
  ('LOOK.Sharp Cafe Porto | Coworking | Events | Retail', 'https://www.look-sharp.net', 'looksharp.design'),
  ('Maus Hábitos', 'https://www.maushabitos.com', 'maushabitos'),
  ('NGO Décimas de Leveza', 'https://www.meetup.com/ngo-decimas-de-leveza/', 'deleveza.pt'),
  ('Nope Pelmeni & Dumplings Bar Friends', 'https://www.meetup.com/nope-pelmeni-bar-friends/', 'nopenopenbar'),
  ('OWASP Porto', 'https://owasp.org/www-chapter-porto/', 'owasp_porto'),
  ('Portal - TTRPG & Board Gaming', 'https://www.meetup.com/portal-ttrpg-board-gaming/', 'portal_pt'),
  ('Porto Business Network', 'https://portobusiness.network', null),
  ('Porto Future Tech', 'https://www.meetup.com/porto-future-tech/', null),
  ('Porto Internationals and Locals', 'https://www.meetup.com/porto-internationals-locals/', 'portointernationals'),
  ('Porto Réveillon - The Grand Finale 2026/27 - 14ª Edição', null, 'portoreveillon'),
  ('Porto Social Club', 'https://www.meetup.com/porto-cultura-conversa-culture-conversation/', null),
  ('PortoFoodiesClub', 'https://portofoodiesclub.com', 'portofoodiesclub'),
  ('Prestige Invictus Music', 'https://www.eventbrite.com/o/prestige-invictus-music-122077668455', null),
  ('Property Deal Network - PDN - Investor Networking', 'https://www.propertydealnetwork.com', null),
  ('Rafa''s Wellbeing Events - Events and Recommendations', 'https://www.meetup.com/rafas-wellbeing-events/', null),
  ('RE · Learn to Reconnect — Gemny Ibarra Salamanca', 'https://learntoreconnect.com', 'learntoreconnect'),
  ('Sobremesa(tech)', 'https://sobremesa.tech', 'sobremesatech'),
  ('The Build Room', 'https://www.meetup.com/the-build-room/', null),
  ('The Social Hub - Porto', 'https://www.thesocialhub.co/porto/', null),
  ('Throwback Porto', 'https://www.eventbrite.es/o/throwback-barcelona-50805747053', 'throwback_parties'),
  ('Toshio Restaurante', 'https://www.eventbrite.pt/o/toshio-restaurante-121981232093', null),
  ('Upside Club', 'https://luma.com/upsideclub', null),
  ('Vegan geeks', 'https://www.meetup.com/vegan-geeks/', 'vegan_geek'),
  ('Visit Maia', 'https://www.visitmaia.pt', 'visitmaia_oficial'),
  ('Yoga & Thai massage Porto', 'https://www.meetup.com/yoga-thai-massage-porto/', null)
) as v(name, website_url, instagram)
where o.organizer_key = public.match_key(v.name);

create or replace function public.organizer_links()
returns table (name text, website_url text, instagram text)
language sql stable security definer set search_path = public as $$
  with partners as (
    select unnest(p.other_names || p.name) as name, p.name as main, p.website_url, p.instagram
    from public.partner_organisers p
  ), links as (
    select p.name, coalesce(p.website_url, o.website_url) as website_url, coalesce(p.instagram, o.instagram) as instagram
    from partners p
    left join public.organizer_profiles o on o.organizer_key = public.match_key(p.main)
    union all
    select o.organizer_name, o.website_url, o.instagram
    from public.organizer_profiles o
    where not exists (select 1 from partners p where public.match_key(p.name) = o.organizer_key)
  )
  select * from links where links.website_url is not null or links.instagram is not null;
$$;
revoke execute on function public.organizer_links() from public;
grant execute on function public.organizer_links() to anon, authenticated;

-- 2. Eventbrite refuses its resized photos (img.evbuc.com) when the link lost its signature ("s=") on
--    the way in. The original photo inside the link needs none, so the event uses that instead.
create or replace function public.fix_event_image_url()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.image_url ~* '^https://img\.evbuc\.com/https%3A%2F%2Fcdn\.evbuc\.com%2F' and new.image_url !~ '[?&]s=' then
    new.image_url := replace(replace(
      split_part(substr(new.image_url, length('https://img.evbuc.com/') + 1), '?', 1),
      '%3A', ':'), '%2F', '/');
  end if;
  return new;
end;
$$;
drop trigger if exists events_fix_image_url on public.events;
create trigger events_fix_image_url before insert or update of image_url on public.events
  for each row execute function public.fix_event_image_url();

-- Upcoming events only, so nothing else is touched.
update public.events set image_url = image_url
where starts_at > now() and image_url like 'https://img.evbuc.com/%' and image_url !~ '[?&]s=';

-- An Instagram photo link that ran out: the event's own Ticket Tailor photo replaces it.
update public.events
set image_url = 'https://uploads.tickettailorassets.com/c_scale,w_800/v1/production/userfiles/npdizpsqglh6fzwztqlb.jpg?_a=BAAAEvGY'
where source_url like 'https://www.tickettailor.com/events/pulse8/2581270%' and image_url like '%cdninstagram.com%';

notify pgrst, 'reload schema';

commit;
