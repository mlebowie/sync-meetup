-- Follow-up to 20261221134915_checkin_onboarding.
--
-- Profile nudge. Once someone who joined at a live check-in has seen the post-event tour
--    (finished it, or tapped Later), the tour itself never comes back. If their photo,
--    nationality or neighbourhood is still empty, Home shows a small banner instead, on every
--    visit and every device, until the details are filled in or they close it.
--      * profile_nudge_dismissed_at: when they closed the banner (null = still showing).
--      * checkin_profile_nudge(): true while the banner is due (the app checks which fields are empty).
--      * dismiss_profile_nudge(): closes it for good.
--

alter table public.profiles add column if not exists profile_nudge_dismissed_at timestamptz;

create or replace function public.checkin_profile_nudge()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p
     where p.id = auth.uid()
       and p.checkin_onboarding_at is not null
       and p.profile_nudge_dismissed_at is null
  );
$$;

revoke execute on function public.checkin_profile_nudge() from public, anon;
grant execute on function public.checkin_profile_nudge() to authenticated;

create or replace function public.dismiss_profile_nudge()
returns void language sql security definer set search_path = public as $$
  update profiles
     set profile_nudge_dismissed_at = coalesce(profile_nudge_dismissed_at, now())
   where id = auth.uid();
$$;

revoke execute on function public.dismiss_profile_nudge() from public, anon;
grant execute on function public.dismiss_profile_nudge() to authenticated;
