-- SYNC: a push notification when a connection sends you a message.
--
-- Each new message calls the send-tag-reminders edge function at once (pg_net, the same way the
-- hourly job does), which asks public.message_push_target() who to notify and sends
-- "Ana sent you a message" to the recipient's devices. The push never includes what the message
-- says: chats stay private to the two members.
--
-- One push per burst: a message gets no push when the same person sent the recipient another
-- message they haven't read in the 30 minutes before it.
--
-- This file adds rules only. It does not change auth settings, email settings,
-- public.user_roles or any existing RLS policy.

begin;

-- 1. Who to notify about one message, with every device to send it to. Service role only.
create or replace function public.message_push_target(p_message_id uuid)
returns table (recipient_id uuid, sender_id uuid, sender_first_name text, subscriptions jsonb)
language sql stable security definer set search_path = public as $$
  select me.user_id, m.sender_id, nullif(btrim(p.first_name), ''),
         jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
    from messages m
    join chat_room_members me on me.room_id = m.room_id and me.user_id <> m.sender_id
    join push_subscriptions s on s.user_id = me.user_id
    left join profiles p      on p.id = m.sender_id
   where m.id = p_message_id
     and m.created_at > now() - interval '1 hour'
     -- Already told about this burst: an earlier unread message from them in the last 30 minutes.
     and not exists (
       select 1 from messages prev
        where prev.room_id = m.room_id
          and prev.sender_id = m.sender_id
          and prev.id <> m.id
          and prev.created_at < m.created_at
          and prev.created_at >= m.created_at - interval '30 minutes'
          and (me.last_read_at is null or prev.created_at > me.last_read_at)
     )
   group by me.user_id, m.sender_id, p.first_name;
$$;
revoke execute on function public.message_push_target(uuid) from public, anon, authenticated;
grant execute on function public.message_push_target(uuid) to service_role;

-- 2. Each new message asks the edge function to send its push. Never blocks or fails the message.
create or replace function public.messages_request_push()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    perform net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'sync_project_url') || '/functions/v1/send-tag-reminders',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'sync_service_role_key')
      ),
      body := jsonb_build_object('message_id', new.id),
      timeout_milliseconds := 30000
    );
  exception when others then
    -- No pg_net or vault secrets (local database): the message is saved without a push.
    null;
  end;
  return new;
end $$;
revoke execute on function public.messages_request_push() from public, anon, authenticated;

drop trigger if exists messages_request_push on public.messages;
create trigger messages_request_push
  after insert on public.messages
  for each row execute function public.messages_request_push();

commit;
