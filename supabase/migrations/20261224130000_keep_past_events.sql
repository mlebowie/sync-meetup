-- Past events keep their Attends, check-ins, tags and reviews.
--
-- The collector used to delete every event that started more than two days ago, and the
-- foreign keys (ON DELETE CASCADE) removed its attendance, signals and event_reviews too.
-- That erased the 12 December 2026 partner run and cut the 72-hour tagging window short.
-- The collector now keeps published events; this trigger is the safety net for every other route.

CREATE OR REPLACE FUNCTION public.keep_attended_past_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Upcoming events can still be deleted (e.g. when a series is stopped).
  IF OLD.starts_at <= now() AND (
       EXISTS (SELECT 1 FROM public.attendance WHERE event_id = OLD.id)
    OR EXISTS (SELECT 1 FROM public.signals WHERE event_id = OLD.id)
    OR EXISTS (SELECT 1 FROM public.event_reviews WHERE event_id = OLD.id)
  ) THEN
    RETURN NULL; -- skip this row; the rest of the delete goes ahead
  END IF;
  RETURN OLD;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.keep_attended_past_events() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS events_keep_attended_past ON public.events;
CREATE TRIGGER events_keep_attended_past
  BEFORE DELETE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.keep_attended_past_events();

CREATE OR REPLACE FUNCTION public.extend_event_series(_series_key text DEFAULT NULL, _horizon_days int DEFAULT 42)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  s record;
  t public.events;
  last_local timestamp;
  nxt timestamp;
  horizon timestamp := (now() AT TIME ZONE 'Europe/Lisbon') + make_interval(days => _horizon_days);
  added integer := 0;
  guard integer;
BEGIN
  -- Signed-in callers must be admins; the scheduler (no user) may always run it.
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Admins only';
  END IF;

  FOR s IN
    SELECT DISTINCT series_key FROM public.events
    WHERE series_key IS NOT NULL AND (_series_key IS NULL OR series_key = _series_key)
  LOOP
    -- The latest date that is not hidden carries the series' current details.
    SELECT * INTO t FROM public.events
    -- Past dates stay in the table now, so only the last two days count: a series
    -- whose upcoming dates were all hidden still stops, as it did before.
    WHERE series_key = s.series_key AND review_status <> 'rejected'
      AND starts_at > now() - interval '2 days'
    ORDER BY starts_at DESC LIMIT 1;
    CONTINUE WHEN t.id IS NULL OR t.recurrence = 'one-off' OR NOT t.generate_dates;

    SELECT max(starts_at) AT TIME ZONE 'Europe/Lisbon' INTO last_local
    FROM public.events WHERE series_key = s.series_key;

    guard := 0;
    LOOP
      nxt := public.next_series_date(last_local, t.recurrence);
      EXIT WHEN nxt IS NULL OR nxt > horizon OR guard >= 60;
      EXIT WHEN t.repeat_until IS NOT NULL AND nxt::date > t.repeat_until;
      guard := guard + 1;
      last_local := nxt;
      CONTINUE WHEN (nxt AT TIME ZONE 'Europe/Lisbon') < now();

      INSERT INTO public.events
      SELECT (jsonb_populate_record(NULL::public.events, to_jsonb(t) || jsonb_build_object(
        'id', gen_random_uuid(),
        'source_event_id', left(split_part(t.source_event_id, '~', 1), 180) || '~' || to_char(nxt, 'YYYY-MM-DD'),
        'starts_at', nxt AT TIME ZONE 'Europe/Lisbon',
        'ends_at', CASE WHEN t.ends_at IS NULL THEN NULL
                        ELSE (nxt AT TIME ZONE 'Europe/Lisbon') + (t.ends_at - t.starts_at) END,
        'series_generated', true,
        'attendee_count', NULL,
        'created_at', now(),
        'updated_at', now(),
        'last_seen_at', now()
      ))).*
      ON CONFLICT (source, source_event_id) DO NOTHING;
      IF FOUND THEN added := added + 1; END IF;
    END LOOP;
  END LOOP;
  RETURN added;
END;
$$;
