# Roadmap

## Social sign-in buttons
- [x] Enable Google, Apple, Microsoft providers via Configure Social Login
- [x] Add Google sign-in button (Login page)
- [x] Add Apple sign-in button (Login page)
- [x] Add Microsoft sign-in button (Login page)

## Real Porto events with photos
- [x] Replace dead Unsplash URLs in `mockData.ts` (3 IDs, 4 usages)
- [x] Swap real Porto photography into signature events (Douro sunset, Matosinhos beach, Ribeira, Dom Luís bridge, Casa da Música)
- [x] Calendar "Last attended events" cards now show event photos
- [x] Demo profile calendar seeded with registered + wishlisted Porto events so Coming Up / wishlist show real content
## Event title → event preview
- [x] Clicking an event card title opens the same event preview as the "View more" button

## Attending button two-step cancel
- [x] Clicking "Attending" arms a "Cancel registration?" state; second click opens a confirmation dialog
- [x] Applies to event cards and the event preview modal

## Ratings pill → testimonials
- [x] Clicking the "% would bring a friend" pill scrolls to the testimonials section in the event modal

## Auto-open event group chat
- [x] Group chat opens automatically 10s after registering
- [x] Subtext notes the chat disappears 48 hours after the event

## Real events from Eventbrite, Meetup & Lu.ma
- [x] Firecrawl-based collector edge function (`scrape-events`)
- [x] `events` + `event_scrape_runs` tables, AI labelling of vibe/group size (activity level + intensity merged into one Vibe field, Nov 2026)
- [x] Daily automatic refresh (05:20 UTC), keeps yesterday's events if a refresh fails
- [x] Homefeed, search, carousels, calendar and notifications read real events
- [x] "View on Eventbrite/Meetup/Lu.ma" link in the event preview

## English-language event eligibility
- [x] Keep events conducted in English, including multilingual events that support English
- [x] Translate listing copy only when the event is confirmed to support English
- [x] Exclude Portuguese-only and ambiguous non-English events
- [ ] Refresh and verify existing upcoming events

## Daily event curation
- [x] Review state on collected events (waiting / published / hidden); feed shows published only
- [x] Admin role + `has_role` check; `/curate` review page with edit, publish, hide, publish-all, source filter
- [x] Collector never resurrects hidden events and keeps approved wording
- [x] In-app badge with the number waiting (admins only)
- [x] Removed the dead Events / Interests / Community links from the top bar
- [ ] Daily reminder email — blocked: needs a sender domain connected to the app
- [x] Grant admin role — Emilie (emiliexw@gmail.com) granted admin in user_roles

## Onboarding socialiser profiles
- [x] Compare socialiser archetypes with direct interest selection and recommend the strongest onboarding flow
- [x] Add a three-question behavioral onboarding flow with a flexible social-style result
- [x] Group interest choices by category and require 3–5 selections
- [x] Use social style to rank matching event formats before showing the personalized feed

## Invite a friend (Nov 2026)
- [x] "Bring someone along?" in the pop-up after Attend: pick mutual connections, most events together first; people already going are shown but can't be picked
- [x] "Invite friends" / "Invite more" on event cards once you're going, with who you invited
- [x] Invite row under each event in Coming Up on the calendar page
- [x] Bottom sheet on phones, dialog on desktop; "Copy event link" for friends not on SYNC; Undo in the sent toast
- [ ] Deliver invites to the invited person (needs connections and attending in Supabase, below): `event_invites` table, a notification with Attend / Not this time, and accepted / pending status on the card

## ⚠️ Before inviting real users: move user data from the device to Supabase
Today only events live in Supabase. Profiles, attending, wishlist, ratings, event photos and connections are saved in each person's browser, so users can't see each other and lose everything if they switch device or clear the browser.
- [ ] Profiles table in Supabase (name, photo, interests, social style) with privacy rules for who sees what (e.g. date of birth)
- [ ] Attending list in Supabase, so attendees can see who else is going
- [ ] Connections / follows in Supabase
- [ ] Wishlist, ratings and event photos in Supabase
- [ ] Replace the built-in sample people and group chats with real data

## Notifications: bell and phone push (Dec 2026)
- [x] `notifications` table: one row per message per member, read live by the bell (Supabase Realtime)
- [x] Web push: manifest + icons, `public/sw.js` (push only, no caching), `push_subscriptions`, `send-push` edge function
- [x] Tag reminders land in the bell and on phones (`queue_tag_notifications`, run by the hourly reminder job)
- [x] Host check-in page: "Notify everyone who checked in" after the event (review and tag)
- [x] "Turn on notifications" after check-in and Attend; Add to Home Screen hint on iPhone
- [ ] Set VAPID keys (Supabase secrets + `VITE_VAPID_PUBLIC_KEY` in Vercel) — nothing is pushed until then
- [ ] Notification settings on the profile page (turn off on this device)
- [ ] More kinds: "You and Ana tagged each other", unread messages, event changes
