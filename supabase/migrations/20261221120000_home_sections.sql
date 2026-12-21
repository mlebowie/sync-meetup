-- SYNC: homefeed sections added from /curate (Add section), such as "Get Race Ready!".
--
-- A section has a headline and a subheading and sits after one of the homefeed's built-in
-- sections (after_section); position orders sections that share the same spot. Events join a
-- section in /curate with the tag `section:<id>`. interest_ids limits a section to members with
-- one of those interests; empty means every member sees it.
--
-- Everyone can read active sections (the homefeed needs them, signed in or not). Only the SYNC
-- admin (is_sync_admin()) can add, change or remove them.
--
-- This file adds rules only. It does not change auth settings, public.user_roles or any
-- existing RLS policy.

begin;

create table if not exists public.home_sections (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{1,59}$'),
  headline text not null check (char_length(btrim(headline)) between 1 and 60),
  subheading text not null default '' check (char_length(subheading) <= 200),
  interest_ids text[] not null default '{}',
  after_section text not null default 'partners'
    check (after_section in ('start', 'member-start', 'partners', 'friends-love', 'recommended', 'just-added', 'popular')),
  position int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.home_sections enable row level security;

drop policy if exists "home_sections read active" on public.home_sections;
create policy "home_sections read active" on public.home_sections
  for select using (active or public.is_sync_admin());

drop policy if exists "home_sections admin insert" on public.home_sections;
create policy "home_sections admin insert" on public.home_sections
  for insert with check (public.is_sync_admin());

drop policy if exists "home_sections admin update" on public.home_sections;
create policy "home_sections admin update" on public.home_sections
  for update using (public.is_sync_admin()) with check (public.is_sync_admin());

drop policy if exists "home_sections admin delete" on public.home_sections;
create policy "home_sections admin delete" on public.home_sections
  for delete using (public.is_sync_admin());

grant select on public.home_sections to anon, authenticated;
grant insert, update, delete on public.home_sections to authenticated;

-- The section that used to live in the code: same id, so its tagged and listed events stay in it.
insert into public.home_sections (id, headline, subheading, interest_ids, after_section, position)
values (
  'race-ready-2026',
  'Get Race Ready!',
  'Show up for events this week designed to get you and your friends race ready for the upcoming São Silvestre race.',
  '{sports}',
  'partners',
  0
)
on conflict (id) do nothing;

commit;
