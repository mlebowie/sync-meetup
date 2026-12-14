# Sync: Find Your People

I want to create a meetup app called "Sync." It will allow expats to find events exported from other event platforms such as Meetup.com, Eventbrite, and Lu.ma and filter them based on vibe (chill, social or lively), and size of group of participants. The user can choose what they are interested in to curate their personal preferences of events to attend, and can choose 'attend' and thus meet the other participants digitally before the physical meetup. SYNC is a mobile web app designed to connect users to each other post-event so there are no missed connections. Friendships can be formed organically based on previous event activity and trust is built for both the attendees and the event organizers.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://sync-meetup.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/2a9dcf1c-db78-4389-bd6f-365d96a813d2).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Push notifications

Phones get SYNC notifications through web push (see `supabase/migrations/20261214180000_notifications_and_push.sql`).
It stays off until the keys are set:

1. Create a key pair once: `npx web-push generate-vapid-keys`
2. Supabase › Edge Functions › Secrets: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and optionally `VAPID_SUBJECT` (`mailto:you@…`)
3. Vercel › Settings › Environment Variables: `VITE_VAPID_PUBLIC_KEY` (the public key), then redeploy

On iPhone and iPad, notifications only work once SYNC is added to the Home Screen and opened from there.
