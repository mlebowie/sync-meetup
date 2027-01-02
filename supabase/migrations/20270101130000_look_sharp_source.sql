-- LOOK.Sharp Cafe's own events page (look-sharp.net/events) replaces its Meetup
-- group as the source of its events.
ALTER TABLE public.events DROP CONSTRAINT IF EXISTS events_source_check;
ALTER TABLE public.events ADD CONSTRAINT events_source_check CHECK (
  source IN ('eventbrite','meetup','luma','agenda-porto','porto-coffee-week','expat-girls-porto','partner','fisga','ma-to','look-sharp')
);

-- Every day at 06:30 UTC, before the 06:40 retry of failed sources.
SELECT cron.unschedule(jobname) FROM cron.job WHERE jobname = 'sync-collect-look-sharp';
SELECT cron.schedule('sync-collect-look-sharp', '30 6 * * *', $$SELECT public.run_event_collector('look-sharp')$$);
