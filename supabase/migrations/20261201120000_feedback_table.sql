-- SYNC in-app feedback (from feedback_table.sql).
-- Checked against the live schema on 2026-11-30: there was no feedback table and no
-- is_sync_admin() function, and every column below only references auth.users, so nothing
-- needed renaming. Wrapped in a transaction; the body is otherwise as written.

begin;

create table if not exists public.feedback (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  user_id     uuid references auth.users(id) on delete set null,
  kind        text not null check (kind in ('bug', 'idea', 'confusing', 'love')),
  message     text not null check (char_length(message) between 1 and 2000),
  page        text,            -- route the user was on, e.g. /events/123
  user_agent  text,            -- helps reproduce iPhone vs Android issues
  ref         text,            -- sign-up source, if you store one (e.g. socialhub)
  status      text not null default 'new' check (status in ('new', 'seen', 'done'))
);

alter table public.feedback enable row level security;

-- Anyone using the app (signed in or not) may send feedback.
-- A signed-in user can only attach their own id; guests send it with no id.
drop policy if exists "anyone can send feedback" on public.feedback;
create policy "anyone can send feedback"
  on public.feedback for insert
  to anon, authenticated
  with check (user_id is null or user_id = auth.uid());

-- Only the admin account (emiliexw@gmail.com) can read or triage feedback through the app.
-- Everyone else can send but never read. You can also read it in Dashboard -> Table Editor -> feedback.
create or replace function public.is_sync_admin()
returns boolean language sql stable as $$
  select coalesce(lower(auth.jwt() ->> 'email') in ('emiliexw@gmail.com'), false);
$$;
grant execute on function public.is_sync_admin() to anon, authenticated;

drop policy if exists "admin reads feedback" on public.feedback;
create policy "admin reads feedback"
  on public.feedback for select
  to authenticated
  using (public.is_sync_admin());

drop policy if exists "admin updates feedback status" on public.feedback;
create policy "admin updates feedback status"
  on public.feedback for update
  to authenticated
  using (public.is_sync_admin())
  with check (public.is_sync_admin());

create index if not exists feedback_created_at_idx on public.feedback (created_at desc);

commit;
