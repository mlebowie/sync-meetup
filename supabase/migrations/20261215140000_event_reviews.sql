-- Event ratings and reviews, saved to Supabase (until now they stayed on the member's phone).
--
-- One row per member per event: "Would you bring a friend to this next time?" (definitely,
-- maybe or no) and an optional short review. A member can only review an event they registered
-- for, and can read and change only their own reviews. The SYNC admin reads them all in /curate through admin_event_reviews().
--
-- New table and policies only. No existing RLS policy, auth setting, email setting,
-- user_roles or is_sync_admin() is changed.

begin;

create table if not exists public.event_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  rating text not null check (rating in ('definitely', 'maybe', 'no')),
  review text check (review is null or char_length(review) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, event_id)
);
create index if not exists event_reviews_event_idx on public.event_reviews (event_id);

alter table public.event_reviews enable row level security;
revoke all on public.event_reviews from anon;
grant select, insert, update, delete on public.event_reviews to authenticated;

drop policy if exists "Members read own reviews" on public.event_reviews;
create policy "Members read own reviews" on public.event_reviews
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "Members review events they registered for" on public.event_reviews;
create policy "Members review events they registered for" on public.event_reviews
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.attendance a where a.user_id = auth.uid() and a.event_id = event_reviews.event_id)
  );

drop policy if exists "Members update own reviews" on public.event_reviews;
create policy "Members update own reviews" on public.event_reviews
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "Members delete own reviews" on public.event_reviews;
create policy "Members delete own reviews" on public.event_reviews
  for delete to authenticated using (user_id = auth.uid());

-- Keep updated_at current when a member changes their review.
create or replace function public.touch_event_review()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists event_reviews_touch on public.event_reviews;
create trigger event_reviews_touch before update on public.event_reviews
  for each row execute function public.touch_event_review();

-- Attendance tab: add each event's reviews (admin only, same check as before).
create or replace function public.admin_event_reviews(p_days_back int default 90)
returns table (
  event_id uuid, rating text, review text, name text, photo text, created_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_sync_admin() then
    raise exception 'Only the SYNC admin can read reviews' using errcode = '42501';
  end if;
  return query
  select r.event_id, r.rating, r.review,
         nullif(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
         p.photo, r.updated_at
    from public.event_reviews r
    join public.events e on e.id = r.event_id
    left join public.profiles p on p.id = r.user_id
   where e.starts_at >= now() - make_interval(days => greatest(p_days_back, 1))
   order by r.updated_at desc;
end;
$$;
revoke all on function public.admin_event_reviews(int) from public, anon;
grant execute on function public.admin_event_reviews(int) to authenticated;

commit;
