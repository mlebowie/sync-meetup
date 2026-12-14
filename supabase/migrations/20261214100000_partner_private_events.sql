-- Members-only partner events ----------------------------------------------------
-- Some partners (DeHouse, a coworking space) run events only for their own members
-- as well as events open to everyone. Partners with private_events on see a
-- "Public / Members only" choice on each event in their submission form. A
-- members-only event is saved with the 'unlisted' tag: once approved it is kept
-- out of the feed, search and partner sections, and opened only from its link,
-- which the partner shares with their members.

ALTER TABLE public.partner_organisers ADD COLUMN IF NOT EXISTS private_events boolean NOT NULL DEFAULT false;

UPDATE public.partner_organisers
SET private_events = true
WHERE submit_token = 'dehouse-1upwjj' OR name ILIKE 'dehouse%' OR name ILIKE 'de house%';
