-- Last step of moving check-in codes to event_checkin_codes (20270102110000_private_checkin_codes):
--   1. Events whose code is also in events.checkin_code get a new code. QR codes or links made
--      with the old code stop working; the host check-in page shows the new one.
--   2. events.checkin_code goes, with its index and format check.
--
-- Codes made since the move are only in event_checkin_codes, so they stay the same.

do $$
declare
  r record;
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'events' and column_name = 'checkin_code') then
    return;
  end if;

  for r in
    select c.event_id
      from public.event_checkin_codes c
      join public.events e on e.id = c.event_id
     where e.checkin_code = c.code
  loop
    loop
      begin
        update public.event_checkin_codes
           set code = left(replace(gen_random_uuid()::text, '-', ''), 12), created_at = now()
         where event_id = r.event_id;
        exit;
      exception when unique_violation then
        -- Another event already has this code: try again.
      end;
    end loop;
  end loop;
end $$;

alter table public.events drop column if exists checkin_code;
