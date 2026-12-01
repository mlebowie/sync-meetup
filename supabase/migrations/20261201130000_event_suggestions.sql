-- Members suggest events for SYNC: a link to the event's page and an optional note.
-- Anyone can send a suggestion; only admins (the same role that opens /curate) can read and mark them.
-- Adds one new table with its own policies. Nothing existing is changed.

begin;

create table if not exists public.event_suggestions (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  user_id     uuid references auth.users(id) on delete set null,
  url         text not null check (url ~* '^https?://' and char_length(url) <= 500),
  note        text check (char_length(note) <= 500),
  status      text not null default 'new' check (status in ('new', 'added', 'declined'))
);

alter table public.event_suggestions enable row level security;

-- Signed in or not, anyone may suggest. A signed-in person can only attach their own id.
create policy "anyone can suggest events"
  on public.event_suggestions for insert
  to anon, authenticated
  with check (user_id is null or user_id = auth.uid());

create policy "admins read event suggestions"
  on public.event_suggestions for select
  to authenticated
  using (public.has_role(auth.uid(), 'admin'));

create policy "admins mark event suggestions"
  on public.event_suggestions for update
  to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

create index if not exists event_suggestions_created_at_idx on public.event_suggestions (created_at desc);

commit;
