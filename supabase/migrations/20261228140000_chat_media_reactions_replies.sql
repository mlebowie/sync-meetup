-- SYNC chats: reply to a message, react with an emoji, and send a photo or video.
--
--   * messages.reply_to_id: the message this one answers (always in the same chat).
--   * messages.media_*: a file in the private "chat-media" bucket, under the chat's own folder.
--     A message now needs text or a file (before: text).
--   * message_reactions: one reaction per person per message. Taking it back clears the emoji instead
--     of deleting the row, so the change reaches the other person live under the same privacy rule.
--   * orphan_chat_media(): files no message uses any more (a removed connection, a deleted account,
--     a send that failed). The hourly send-tag-reminders job deletes them.
--
-- Only the two people in a chat can see its reactions and open its files, as with messages. Adds
-- policies for the new table and bucket only: no existing policy, auth setting or admin role changes.

begin;

-- 1. Replies and files on messages.
create unique index if not exists messages_room_id_id_key on public.messages (room_id, id);

alter table public.messages
  add column if not exists reply_to_id  uuid,
  add column if not exists media_path   text,
  add column if not exists media_type   text,
  add column if not exists media_width  integer,
  add column if not exists media_height integer;

alter table public.messages
  add constraint messages_reply_same_chat foreign key (room_id, reply_to_id)
    references public.messages (room_id, id) on delete set null (reply_to_id),
  add constraint messages_media_check check (
    (media_path is null and media_type is null and media_width is null and media_height is null)
    or (media_type is not null and media_type in ('image', 'video')
        and media_path like room_id::text || '/%'
        and (media_width is null or media_width between 1 and 20000)
        and (media_height is null or media_height between 1 and 20000))
  ),
  drop constraint messages_body_check,
  add constraint messages_body_check check (
    char_length(btrim(body)) <= 2000 and (char_length(btrim(body)) >= 1 or media_path is not null)
  );

create index if not exists messages_reply_to_idx on public.messages (room_id, reply_to_id) where reply_to_id is not null;
create index if not exists messages_media_path_idx on public.messages (media_path) where media_path is not null;

-- 2. Reactions.
create table if not exists public.message_reactions (
  message_id uuid not null,
  room_id    uuid not null,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  emoji      text check (char_length(emoji) between 1 and 8),
  updated_at timestamptz not null default now(),
  primary key (message_id, user_id),
  foreign key (room_id, message_id) references public.messages (room_id, id) on delete cascade
);
create index if not exists message_reactions_room_idx on public.message_reactions (room_id);
create index if not exists message_reactions_user_idx on public.message_reactions (user_id);

alter table public.message_reactions enable row level security;
revoke all on public.message_reactions from anon, authenticated;
grant select, insert, update on public.message_reactions to authenticated;
grant all on public.message_reactions to service_role;

create policy "see reactions in my chat rooms" on public.message_reactions
  for select to authenticated using (public.is_chat_member(room_id));
create policy "react in my chat rooms" on public.message_reactions
  for insert to authenticated with check (user_id = auth.uid() and public.is_chat_member(room_id));
create policy "change my own reaction" on public.message_reactions
  for update to authenticated using (user_id = auth.uid() and public.is_chat_member(room_id))
  with check (user_id = auth.uid() and public.is_chat_member(room_id));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_reactions') then
    alter publication supabase_realtime add table public.message_reactions;
  end if;
end $$;

-- 3. Files: a private bucket, 25MB a file. Path: <chat room id>/<random name>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-media', 'chat-media', false, 26214400, array['image/jpeg', 'video/mp4', 'video/quicktime', 'video/webm'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.is_chat_media_member(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from chat_room_members
                  where user_id = auth.uid() and room_id::text = split_part(p_path, '/', 1));
$$;
revoke execute on function public.is_chat_media_member(text) from public, anon;
grant execute on function public.is_chat_media_member(text) to authenticated;

create policy "Chat members can open chat media" on storage.objects
  for select to authenticated using (bucket_id = 'chat-media' and public.is_chat_media_member(name));
create policy "Chat members can send chat media" on storage.objects
  for insert to authenticated with check (bucket_id = 'chat-media' and public.is_chat_media_member(name));

-- 4. Files to clear away: a day old and in no message.
create or replace function public.orphan_chat_media()
returns table (path text)
language sql stable security definer set search_path = public as $$
  select o.name
    from storage.objects o
   where o.bucket_id = 'chat-media'
     and o.created_at < now() - interval '1 day'
     and not exists (select 1 from messages m where m.media_path = o.name)
   order by o.created_at
   limit 200;
$$;
revoke execute on function public.orphan_chat_media() from public, anon, authenticated;
grant execute on function public.orphan_chat_media() to service_role;

notify pgrst, 'reload schema';

commit;
