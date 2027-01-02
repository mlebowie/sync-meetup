# Moving SYNC to your own Supabase project

Everything needed is in this repo. The steps below assume you have the code cloned locally and the Supabase CLI installed (`brew install supabase/tap/supabase`).

## 1. Create the project
Create a project at supabase.com (EU region). Copy the **Project URL**, **anon/publishable key**, and **project ref**.

## 2. Rebuild the database
```bash
supabase login
supabase link --project-ref <your-ref>
supabase db push          # runs every file in supabase/migrations/ (tables, roles, has_role(), RLS, grants)
```

## 3. Import your 35 events
In the Supabase SQL editor → Table editor → `events` → Import data from CSV → choose `supabase/seed/events.csv`.
Or with psql:
```bash
psql "<your-db-connection-string>" -c "\copy public.events from 'supabase/seed/events.csv' csv header"
```

## 4. Point the app at the new backend
Edit `.env`:
```
VITE_SUPABASE_URL="https://<your-ref>.supabase.co"
VITE_SUPABASE_PUBLISHABLE_KEY="<your anon key>"
VITE_SUPABASE_PROJECT_ID="<your-ref>"
```
Update `supabase/config.toml` → `project_id = "<your-ref>"`.

## 5. Remove Lovable-only code
- `src/integrations/supabase/client.ts`: remove the `brokeredPreviewStorage` import and the `storage:` line (the default browser storage is fine).
- `src/pages/Login.tsx`: replace `lovable.auth.signInWithOAuth(provider, ...)` with
  `supabase.auth.signInWithOAuth({ provider, options: { redirectTo: window.location.origin } })`
  (use `'azure'` for Microsoft). Then delete `src/integrations/lovable/` and run `npm uninstall @lovable.dev/cloud-auth-js`.
- `vite.config.ts`: remove `lovable-tagger` if present.

## 6. Sign-in providers
Supabase → Authentication → Providers: enable Email and Google (plus Apple/Azure if wanted) with your own OAuth credentials. Add your site URL and `http://localhost:8080` under URL Configuration.

## 7. Become admin again
Sign up in the new app, then run in the SQL editor:
```sql
insert into public.user_roles (user_id, role)
select id, 'admin' from auth.users where email = 'emiliexw@gmail.com'
on conflict do nothing;
```

## 8. Event collector
The collector (`supabase/functions/scrape-events/index.ts`) calls Firecrawl directly for scraping and any
OpenAI-compatible chat endpoint for labelling. It reads these secrets:

- `FIRECRAWL_API_KEY`: your key from firecrawl.dev
- `AI_API_KEY`: key for the AI service
- `AI_API_URL` (optional): defaults to Google Gemini's OpenAI-compatible endpoint; e.g. `https://api.openai.com/v1/chat/completions` for OpenAI
- `AI_MODEL` (optional): defaults to `gemini-3.5-flash-lite`

```bash
supabase secrets set FIRECRAWL_API_KEY=... AI_API_KEY=...
supabase functions deploy scrape-events
```
Daily scheduling stays off. To re-enable later, schedule it with pg_cron in the SQL editor.

## 9. Check & host
`npm install && npm run dev`, sign in, open `/curate`, approve an event, confirm it appears in the feed. Deploy to Vercel/Netlify (build: `npm run build`, output: `dist`, add the three `VITE_` variables).

## 10. Turn the daily collector back on (Nov 2026)
Collection stopped at the end of September because scheduling was left off during the move. To restart it:

1. **Secrets for the functions** (skip any you already set):
   ```bash
   supabase secrets set FIRECRAWL_API_KEY=... AI_API_KEY=...
   ```
2. **Deploy both functions and the new migration:**
   ```bash
   supabase functions deploy scrape-events
   supabase functions deploy parse-event
   supabase db push
   ```
   `db push` creates the daily jobs (Lu.ma 05:00, Meetup 05:05, Eventbrite 05:10, Agenda Porto 05:15 UTC; Porto Coffee Week Mondays 05:20) and lets admins add partner events.
3. **Give the jobs your project address and key**, once, in the SQL editor
   (Project Settings → API for the service role key; it is stored encrypted in Vault, never in the repo):
   ```sql
   select vault.create_secret('https://<your-ref>.supabase.co', 'sync_project_url');
   select vault.create_secret('<service role key>', 'sync_service_role_key');
   ```
4. **Test one run now** instead of waiting for the morning:
   ```sql
   select public.run_event_collector('luma');
   ```
   After a minute or two, new events appear under **Waiting** on `/curate`. Run history:
   `select status, source_counts, events_upserted, error_details from event_scrape_runs order by started_at desc limit 5;`

**If a run shows `paused`:** Firecrawl or the AI service refused the request (usually credits or a wrong key). Fix the key or top up, then run step 4 again.

## 11. Partner events (Expat Girls Porto and others)
On `/curate`, choose **Add partner event**, pick the partner, paste their caption, message or email and the registration link, then **Read details**. Check the draft and either **Add to Waiting** or **Publish now**. Partner events carry the SYNC Partner badge.
To give a regular partner its own option, add it to `PARTNERS` in `src/components/AddPartnerEventDialog.tsx`.

## 12. Themed searches and location filter (Nov 2026)
Besides the daily general run, the collector searches three themes on Mondays and Thursdays:
**sports** (padel, tennis, pickleball and other court sports), **languages** (language exchanges, cafés, tandems)
and **outdoors** (guided walks, walking tours, hikes and day trips leaving from Porto) on Meetup, Eventbrite and Lu.ma.

Only in-person events in Greater Porto (Porto, Gaia, Matosinhos, Maia, Gondomar, Valongo, Póvoa, Vila do Conde, Espinho)
are kept, plus trips that depart from Porto. Online-only events and events in Lisbon or other cities are skipped.

Run one theme by hand: `select public.run_event_collector('meetup', 'sports');`
(themes: `general`, `sports`, `languages`, `outdoors`). Search terms live in `THEMED_PAGES` and `LUMA_QUERIES`
in `supabase/functions/scrape-events/index.ts`.

## 13. Recurring events and Dance (Nov 2026)
- **Repeats** (Edit on /curate and Add partner event): Doesn't repeat, every week, every 2 weeks, or every month
  (same weekday position, e.g. 2nd Wednesday), with an optional last date. Each date is its own event in the same
  series (`series_key`); SYNC creates the next six weeks (`extend_event_series`) and a daily job at 04:50 UTC tops
  them up. Generated dates have `series_generated = true` and copy the status of the date they follow.
- Works for scraped events too. A source's own "every week" sets `recurrence` for the badge only; dates are
  generated only when the curator turns Repeats on (`generate_dates = true`). The collector never overwrites the
  repeat settings of an event it already knows.
- Stopping a series or changing its frequency removes the generated dates after the edited one
  (`clear_upcoming_series_dates`). "Apply to all upcoming dates" copies an edit to the later dates.
- **Dance** is an interest (Outdoors & movement). Salsa, bachata, kizomba, tango, swing, ecstatic dance etc. are
  labelled Dance; Thursday's sports search also looks for dance socials.

## 14. Partner organisers and cross-platform duplicates (Nov 2026)
- `partner_organisers` lists SYNC partners: `name`, `match` (regex on organiser and title), `register_url`
  (their own sign-up page, e.g. Luma), `whatsapp_url`, `bio`. `apply_partner_organisers()` gives their upcoming
  events the SYNC Partner badge, the Register and WhatsApp links and the bio, and keeps one card per partner per
  day (published first, then Luma, Meetup, Eventbrite); other waiting copies are hidden and listed in `also_on`.
  It runs after every collector run and daily at 06:15 UTC. Add a partner:
  ```sql
  insert into partner_organisers (name, match, register_url, whatsapp_url, bio)
  values ('Name', 'regex', 'https://luma.com/...', 'https://chat.whatsapp.com/...', 'One line about them');
  select apply_partner_organisers();
  ```
- The collector treats a new listing as the same event as one already in SYNC when it is on the same Porto day,
  starts within an hour and the titles match (one extends the other, or 80% shared words). It records the page
  in that card's `also_on` ("Also on Meetup · Eventbrite") instead of adding a second card.

## 15. Reusing published descriptions

Every event published from /curate (or by the SYNC Curator) saves its wording in `event_templates`, one row per organiser and title. Templates outlive the events, which are removed two days after they happen.

- When the collector queues a new date from the same organiser with the same series or a matching title, it uses the published description, category, host bio and filters, and flags the card "Description copied from the published …; check the details".
- When the organiser has published events but none with a matching title (Dinnersmate's Wednesday and Friday dinners, say), the card is flagged "… has published events", and the Edit form lists the organiser's published descriptions with a **Use this** button.

To see an organiser's templates in the SQL editor:

```sql
select title, last_starts_at, description from event_templates
where organizer_key = match_key('Dinnersmate Porto') order by updated_at desc;
```

## 16. Fisga agenda (weekly)

`fisga` is a source read straight from https://www.fisga.space/en/agenda (no Firecrawl or AI): every upcoming event page with "In English" goes to Waiting with its description, photo and date. Fisga lists no start times, so each card is flagged "Start time not listed on Fisga's page; add it" and starts at 19:00 until edited. It runs Mondays at 06:10 UTC (`sync-collect-fisga`); to run it now: `select public.run_event_collector('fisga');`

## 17. More sources for thin interests

- `ma-to` (ma.to's Porto listings: all events, workshops, live music, this weekend) runs Mondays and Thursdays at 06:25 UTC (`sync-collect-ma-to`).
- Focus `groups` reads six Meetup groups directly (LOOK.Sharp, Salsa Bachata Kizomba in Porto, Porto Future Tech, 351 Startup Association, Digital Nomads Porto, a weekly language exchange) every day at 06:20 UTC (`sync-collect-meetup-groups`). The languages runs also read three Porto language groups.
- Events whose link is a listing page (an Agenda Porto section, a ma.to list) are keyed by title and day so they cannot overwrite each other, and are flagged to check price and time on the event's own page.

Run once by hand: `select public.run_event_collector('meetup', 'groups'); select public.run_event_collector('ma-to');`

## 18. Automatic curator (test mode first)

`auto-curate` reviews Waiting events at least 24 hours away against their own pages, following the SYNC Curator rules, and decides: publish, publish with Waitlist, hide (only when cancelled, already past or online-only) or keep in Waiting with a Needs review note. The AI drafts the fields; code then checks them before anything can publish: a photo, a listed category, a 25–300 word description, a price (and a paid-event line when tickets cost money), and a start time confirmed by the page itself.

It starts in **test mode**: every decision is written to `curator_decisions` (with the event before and after) and no event changes.

- Run a test: `select public.run_auto_curator(true);` then read `curator_decisions` for the newest `run_id`.
- Switch it on: `update curator_settings set mode = 'live' where id = 1;` and schedule it: `select cron.schedule('sync-auto-curate', '*/20 6-8 * * *', $$select public.run_auto_curator()$$);`
- Switch it off: `update curator_settings set mode = 'test' where id = 1;`

Events it publishes show "Published by curator" in /curate.

## 19. Partner submission links

Each partner in `partner_organisers` has a private link, `/submit/<submit_token>`, for sending their own events: they paste the details (one event or a list, in English or Portuguese), check the drafts, say whether each runs in English, add a photo and send. Events land in Waiting as SYNC partner events with the partner's name, bio, sign-up and WhatsApp links, and a note to check them. Nothing publishes from the link.

- Copy, switch off or replace links in /curate → **Partner links**, which also adds new partners.
- Limits per link: 15 events per send, 40 a day, photos up to 5 MB.
- `auto_merge` (on for Founders Running Club and Unseen Connection) keeps one card per partner per day from other sites' copies; it is off for partners who may hold two events in one day.

## 20. Lu.ma feed, retries, cross-platform prices and Remove

- **Lu.ma**: the Porto calendars the collector read were taken down, so the daily run reads Lu.ma's Discover feed around Porto (`api.lu.ma/discover/get-paginated-events`) and each event's description (`/event/get`) as data: organiser and bio, price, venue, times, photo and sold-out status. The themed runs still search luma.com.
- **Retries**: `sync-retry-failed` (06:40 and 07:40 UTC) re-runs any source whose latest run today failed. By hand: `select public.retry_failed_collections();` or `select public.run_event_collector('eventbrite');`.
- **Different prices**: when the same event turns up on another platform with another price, the card gets *Different price on <platform>: X (card says Y)*.
- **Remove** (/curate): hides an event and records a rule in `collector_exclusions` (this event, every date of the series, everything from the organiser, or titles with certain words) that the collector skips from then on. Other Waiting events the rule covers are hidden too. Undo by deleting the rule and moving the event back from Hidden.
- **Missing** badge (/curate): organiser, price or address not filled in.

## 21. Duplicates across platforms

Before an event reaches Waiting, the collector compares it with every upcoming event already in SYNC:

- **Certainly the same** (same Porto day, start within an hour, nearly the same title): no second card. The new page is added to the existing card's "also on" links, and a different price is flagged on it.
- **Possibly the same** (another platform, same day, start within three hours, a shared title word and the same venue or organiser — or most title words shared): the new card is added with the note `Possible duplicate of "…" on <platform> (time, price); keep one and Hide the other`, and the other card, if still in Waiting, gets the matching note.

These notes, and "Different price on …", survive later collector runs until the card is saved, and the automatic curator never publishes a card that carries one.

## 22. Long descriptions

Each collector run ends by shortening up to 8 Waiting descriptions that run over 300 words (Lu.ma's often do). The AI rewrites them in 120–250 words, and fills any empty Event details field (organiser, price, venue, address) that the text states. The card gets the note "Description shortened from N to M words; check it against the event page", and later runs keep the short version. Events a curator has saved are never touched. Edit on /curate shows the word count and marks it red over 300.

## 23. Markets are pop-up events

A one-day event with "market" or "markets" in its title (Christmas market, vintage market, makers' market) is always filed under **Pop-up events**. A trigger on `events` (`markets_are_pop_up`, using `is_one_day_market`) sets it on every insert or edit, whoever saves it: the collector, the automatic curator, the partner form, Add event or Edit on /curate. An event that ends on a later day (set with the last-day field) keeps its own category; an evening market that closes after midnight still counts as one day. The forms pick Pop-up events as soon as the title says market. The migration also re-files the markets already in SYNC.

## 24. Event Full instead of a SYNC waitlist

SYNC sells no tickets in the MVP, so it keeps no waitlist of its own. An event tagged `sold-out` shows **Event Full** on a button that does nothing. If the event's own platform keeps a waitlist (Meetup, Eventbrite, Lu.ma), add the tag `platform-waitlist` too: the card and the event page then show "Join the waitlist on <platform> ↗", linking to the registration page (or the listing). Both are set in Edit on /curate ("Event full" and "Its platform keeps a waitlist"); the badge in /curate reads "Full" or "Full · waitlist link". The automatic curator drops `platform-waitlist` when spots open again.

## LOOK.Sharp from its own website (Jan 2027)
LOOK.Sharp Cafe's events come from look-sharp.net/events (source `look-sharp`, daily at 06:30 UTC), not from its
Meetup group, which every Meetup run skips. Each date is its own card. Code: `supabase/functions/scrape-events/looksharp.ts`.
Run it by hand: `select public.run_event_collector('look-sharp');`
