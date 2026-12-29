-- A connection's interests, for their profile card.
--
-- connection_interests(other): the interest ids the other person picked, only when the two of you are
-- connected. Religion and spirituality are left out here, in the database, so they never leave it.
-- Returns nothing else from the profile. Does not change auth settings, public.user_roles,
-- is_sync_admin() or any RLS policy.

begin;

create or replace function public.connection_interests(p_other_id uuid)
returns text[]
language sql stable security definer set search_path = public as $$
  select array(
    select i from unnest(p.interests) with ordinality as t(i, n)
     where i not in ('religion', 'spirituality') order by n)
    from profiles p
   where p.id = p_other_id
     and exists (select 1 from connections c
                  where (c.user_a = auth.uid() and c.user_b = p_other_id)
                     or (c.user_b = auth.uid() and c.user_a = p_other_id));
$$;
revoke execute on function public.connection_interests(uuid) from public, anon;
grant execute on function public.connection_interests(uuid) to authenticated;

commit;
