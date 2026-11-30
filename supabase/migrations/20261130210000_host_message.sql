-- Host message ------------------------------------------------------------------
-- A message from the organiser that SYNC shows to everyone who registers, as the
-- first message in the event's group chat. Partners write it on their submission
-- link; Emilie can write or edit it for any event on /curate.
-- Adds one column only: no policy, auth or role changes. Events are already
-- readable by everyone, and only admins (and the partner-submit function) write them.
ALTER TABLE public.events ADD COLUMN IF NOT EXISTS host_message text;
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_host_message_length;
ALTER TABLE public.events
  ADD CONSTRAINT events_host_message_length CHECK (host_message IS NULL OR char_length(host_message) <= 1000);
