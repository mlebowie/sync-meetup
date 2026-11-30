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

-- Each partner's standard message ------------------------------------------------
-- Set per partner in Partner links on /curate. It fills in on the partner's events
-- (sent through their link, or collected under their name) that have no message of
-- their own. Clearing an event's own message brings the standard one back.
ALTER TABLE public.partner_organisers ADD COLUMN IF NOT EXISTS host_message text;
ALTER TABLE public.partner_organisers DROP CONSTRAINT IF EXISTS partner_organisers_host_message_length;
ALTER TABLE public.partner_organisers
  ADD CONSTRAINT partner_organisers_host_message_length CHECK (host_message IS NULL OR char_length(host_message) <= 1000);

CREATE OR REPLACE FUNCTION public.events_fill_host_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF nullif(btrim(coalesce(NEW.host_message, '')), '') IS NULL THEN
    NEW.host_message := (
      SELECT p.host_message FROM public.partner_organisers p
      WHERE p.host_message IS NOT NULL
        AND (p.id = NEW.submitted_by OR p.name = NEW.organizer_name)
      ORDER BY (p.id = NEW.submitted_by) DESC
      LIMIT 1
    );
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.events_fill_host_message() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS events_fill_host_message ON public.events;
CREATE TRIGGER events_fill_host_message
  BEFORE INSERT OR UPDATE OF host_message, organizer_name, submitted_by ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.events_fill_host_message();

-- A new or changed standard message reaches the partner's upcoming events that
-- still show the old standard message or none.
CREATE OR REPLACE FUNCTION public.partner_host_message_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.events e
  SET host_message = NEW.host_message
  WHERE (e.submitted_by = NEW.id OR e.organizer_name = NEW.name)
    AND coalesce(e.ends_at, e.starts_at) > now() - interval '2 days'
    AND (e.host_message IS NULL OR e.host_message IS NOT DISTINCT FROM OLD.host_message);
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.partner_host_message_changed() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS partner_host_message_changed ON public.partner_organisers;
CREATE TRIGGER partner_host_message_changed
  AFTER UPDATE OF host_message ON public.partner_organisers
  FOR EACH ROW WHEN (OLD.host_message IS DISTINCT FROM NEW.host_message)
  EXECUTE FUNCTION public.partner_host_message_changed();
