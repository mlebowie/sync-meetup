-- Markets are pop-up events -----------------------------------------------------------
-- A one-day event with "market" in its title (a Christmas market, a vintage
-- market, a makers' market) is always filed under Pop-up events, whoever set
-- its category: the collector, the automatic curator, a partner or an edit.
-- Markets over several days (an end on a later day) keep their category.
CREATE OR REPLACE FUNCTION public.is_one_day_market(_title text, _starts timestamptz, _ends timestamptz)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT coalesce(_title, '') ~* '\mmarkets?\M'
     AND (_ends IS NULL
          OR (_ends AT TIME ZONE 'Europe/Lisbon')::date = (_starts AT TIME ZONE 'Europe/Lisbon')::date
          -- An evening market that closes after midnight is still one day.
          OR _ends - _starts <= interval '18 hours');
$$;

CREATE OR REPLACE FUNCTION public.markets_are_pop_up()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF public.is_one_day_market(NEW.title, NEW.starts_at, NEW.ends_at) THEN
    NEW.category := 'Pop-up events';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS events_markets_are_pop_up ON public.events;
CREATE TRIGGER events_markets_are_pop_up
  BEFORE INSERT OR UPDATE OF title, category, starts_at, ends_at ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.markets_are_pop_up();

-- Events already in SYNC.
UPDATE public.events
SET category = 'Pop-up events', updated_at = now()
WHERE category IS DISTINCT FROM 'Pop-up events'
  AND public.is_one_day_market(title, starts_at, ends_at);
