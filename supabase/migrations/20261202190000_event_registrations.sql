-- Event registrations: who clicked "Attend" on which event, saved with the account.
-- Until now "Attend" was only kept in each person's browser, so nobody (admins included)
-- could see who was going to what, and a member's list didn't follow them to a new device.
-- Members manage only their own registrations; admins can read all of them.
-- Adds one new table with its own policies. Nothing existing is changed.

begin;

create table if not exists public.event_registrations (
  user_id     uuid not null references auth.users(id) on delete cascade,
  event_id    uuid not null references public.events(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, event_id)
);

create index if not exists event_registrations_event_id_idx on public.event_registrations (event_id);

alter table public.event_registrations enable row level security;

drop policy if exists "members read own registrations" on public.event_registrations;
create policy "members read own registrations"
  on public.event_registrations for select
  to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

drop policy if exists "members register themselves" on public.event_registrations;
create policy "members register themselves"
  on public.event_registrations for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "members cancel own registrations" on public.event_registrations;
create policy "members cancel own registrations"
  on public.event_registrations for delete
  to authenticated
  using (user_id = auth.uid());

grant select, insert, delete on public.event_registrations to authenticated;

commit;
