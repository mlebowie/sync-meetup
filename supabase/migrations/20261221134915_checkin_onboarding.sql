-- Post-event onboarding for people who joined SYNC at a live check-in.
--
-- Signing up from an event's QR code or check-in link (with Google or email) skips the full
-- onboarding, so these members never see how SYNC works and usually have no country,
-- neighbourhood or photo. After that event ends, the app opens a short tour (/welcome) the first
-- time they come back: how it works, their interests, the missing profile details, then a link
-- back to tag the people they met.
--
--   * checkin_onboarding_at: when they finished or dismissed it for good (null = not yet).
--   * pending_checkin_onboarding(): the event that brought them in, while the tour is due.
--   * finish_checkin_onboarding(): marks it done for the signed-in member.
--
-- Only accounts created after this migration are offered the tour, so earlier check-in
-- sign-ups are not interrupted.

alter table public.profiles add column if not exists checkin_onboarding_at timestamptz;

create or replace function public.pending_checkin_onboarding()
returns table (
  event_id uuid,
  checkin_code text,
  title text,
  organizer_name text,
  venue_name text,
  starts_at timestamptz,
  ended_at timestamptz,
  tag_until timestamptz,
  checked_in_count integer
)
language sql stable security definer set search_path = public as $$
  with me as (
    select p.id, p.created_at
      from profiles p
     where p.id = auth.uid()
       and p.checkin_onboarding_at is null
       and p.created_at >= timestamptz '2026-12-21 14:00:00+00'
  ),
  first_checkin as (
    -- The first event they checked in to, if they created their account there
    -- (account made within an hour either side of checking in).
    select a.event_id, a.confirmed_at
      from attendance a
      join me on me.id = a.user_id
      join events e on e.id = a.event_id
     where a.confirmed_at is not null
       and e.checkin_code is not null
     order by a.confirmed_at
     limit 1
  )
  select e.id,
         e.checkin_code,
         e.title,
         e.organizer_name,
         e.venue_name,
         e.starts_at,
         event_effective_end(e.starts_at, e.ends_at),
         event_effective_end(e.starts_at, e.ends_at) + interval '72 hours',
         (select count(*)::int from attendance x where x.event_id = e.id and x.confirmed_at is not null)
    from first_checkin f
    join me on true
    join events e on e.id = f.event_id
   where abs(extract(epoch from (me.created_at - f.confirmed_at))) <= 3600
     -- Only once the event is over, and not forever after it.
     and now() >= event_effective_end(e.starts_at, e.ends_at)
     and now() <= event_effective_end(e.starts_at, e.ends_at) + interval '30 days';
$$;

revoke execute on function public.pending_checkin_onboarding() from public, anon;
grant execute on function public.pending_checkin_onboarding() to authenticated;

create or replace function public.finish_checkin_onboarding()
returns void language sql security definer set search_path = public as $$
  update profiles
     set checkin_onboarding_at = coalesce(checkin_onboarding_at, now())
   where id = auth.uid();
$$;

revoke execute on function public.finish_checkin_onboarding() from public, anon;
grant execute on function public.finish_checkin_onboarding() to authenticated;
