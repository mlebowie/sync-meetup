import { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import syncWordmark from '@/assets/sync-wordmark-ruby.svg';

export const PRIVACY_EMAIL = 'hello@mail.sync-meetup.app';

const H2 = ({ children }: { children: ReactNode }) => (
  <h2 className="mt-10 mb-3 text-lg font-semibold text-foreground">{children}</h2>
);
const P = ({ children }: { children: ReactNode }) => <p className="mb-4">{children}</p>;
const UL = ({ items }: { items: ReactNode[] }) => (
  <ul className="mb-4 list-disc space-y-2 pl-5">
    {items.map((item, i) => (
      <li key={i}>{item}</li>
    ))}
  </ul>
);
const Mail = () => (
  <a href={`mailto:${PRIVACY_EMAIL}`} className="text-primary-text underline underline-offset-2 hover:text-primary-hover">
    {PRIVACY_EMAIL}
  </a>
);

/** SYNC's privacy policy (test phase), from Emilie's draft of 3 December 2026. */
const Privacy = () => (
  <main className="min-h-screen bg-[#FCFAF3]">
    <div className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6 sm:py-10">
      <header className="mb-10 flex justify-center">
        <Link to="/" aria-label="SYNC, return home" className="rounded-md p-1 hover:opacity-80 transition-opacity">
          <img src={syncWordmark} alt="" className="h-8 w-auto" />
        </Link>
      </header>

      <article className="text-[15px] leading-6 text-muted-foreground">
        <h1 className="font-display text-[28px] leading-9 font-light tracking-[0.015em] text-foreground sm:text-4xl">
          Privacy policy
        </h1>
        <p className="mt-2 mb-8 text-sm">Test phase · Last updated 2 January 2027</p>

        <P>This policy covers SYNC, both the test version you are using now and the mobile app that will follow it.</P>

        <H2>Who we are</H2>
        <P>
          SYNC is run by Emilie Wong, Porto, Portugal. For any question about your data, email <Mail />.
        </P>

        <H2>What we collect</H2>
        <P>
          <strong className="text-foreground">Your account.</strong> Your name, email address, password (stored
          encrypted, so we never see it), date of birth, nationality, city, neighbourhood, profile photo, the interests
          you pick and your answers to the optional quiz. We also record when you accepted this policy, your email
          choices, your founding member number if you are one of our first 100 members and, if you joined through a
          shared link, where that link came from (for example "instagram").
        </P>
        <P>
          <strong className="text-foreground">Events and the people you meet.</strong>
        </P>
        <UL
          items={[
            'The events you register for, and whether you confirmed you went.',
            'Your event ratings and reviews. Only SYNC can read them.',
            'Photos and captions you share from an event, and the photos you like. We make photos smaller first, which also removes their location data.',
            'The people you tag after an event. Tags are private: the person you tag never finds out unless they tag you too.',
            'Your connections (two people who tagged each other after the same event) and the messages, reactions, photos and videos in your one-to-one chats. Only the two of you can see a chat.',
            'The messages you send in an event\'s group chat, and the events you invite your connections to.',
          ]}
        />
        <P>
          <strong className="text-foreground">What you send us.</strong> Feedback messages, with the page you were on
          and your browser type, and the events you suggest.
        </P>
        <P>
          <strong className="text-foreground">Usage statistics.</strong> Vercel Analytics counts page visits without
          cookies and without identifying you.
        </P>
        <P>
          Some things stay only on your device and never reach us: the events you save, your private notes about
          connections and the contact details you enter for
          calendar reminders.
        </P>

        <H2>Why we use it</H2>
        <UL
          items={[
            'To run your account and check you are 18 or over.',
            'To recommend events that suit you.',
            'To let you tag people after an event, connect and chat.',
            'To email you after an event you registered for, reminding you to tag the people you met. You can turn these off in your profile or from any reminder email.',
            'To email you about testing SYNC, only if you ticked that box.',
            'To send you news and offers from SYNC, only if you agreed to receive them. You can stop them at any time from any of these emails.',
            'To recognise our first 100 members as founding members and give them the perks we offer for helping us test SYNC.',
            'To fix problems and improve SYNC, using your feedback and anonymous usage statistics.',
          ]}
        />
        <P>
          Our lawful basis is our agreement to provide SYNC to you (your account, events, tagging, photos, connections, chats,
          reminder emails and founding member perks), your consent (emails about testing SYNC, and news and offers) and
          our legitimate interest in keeping SYNC working well (feedback and usage statistics). We never sell your data
          and we show no advertising.
        </P>

        <H2>Who can see it</H2>
        <P>
          <strong className="text-foreground">Other members.</strong> For 72 hours after an event, other members who
          confirmed they went can see your first name and photo, so they can tag you. Your connections can see your
          first name and photo. Photos you share from an event can be seen, with your first name and profile photo, by
          members who confirmed they went to it, for as long as you leave them up; you can remove yours at any time, and
          SYNC can remove one if someone in it asks us to. Members registered for the same event can read what you write
          in its group chat, with your first name and photo, until 48 hours after the event ends. When you invite a
          connection to an event, they see that it came from you. If you register for an event a connection invited you
          to, they see that you're going. If you choose "Not this time", we save your answer but don't tell them. Nobody
          else sees your tags, connections or messages, and nobody sees the rest of your
          profile.
        </P>
        <P>
          <strong className="text-foreground">Services that run SYNC.</strong>
        </P>
        <UL
          items={[
            'Supabase: database, sign-in and file storage, hosted in London.',
            'Vercel: hosting and anonymous usage statistics.',
            'Resend: sends the reminder emails.',
            'Google Fonts and Unsplash: the typeface and some images, loaded from their servers.',
            'Google, only if you choose to sign in with it.',
          ]}
        />
        <P>
          Some of these are based in the United States. Those transfers are covered by the EU-US Data Privacy Framework
          or the European Commission's standard contractual clauses.
        </P>

        <H2>How long we keep it</H2>
        <P>
          We keep your account for as long as you use SYNC. When SYNC moves from this test version to a mobile app, your
          account carries over with your profile, connections and messages, so you won't need to sign up again.
        </P>
        <P>
          We delete an event's group chat within a day of it closing, which is 48 hours after the event ends.
        </P>
        <P>
          You can delete your account yourself at the bottom of your profile; we email you a link to confirm first.
          If you delete your account or ask us to, we delete it and everything linked to it, including your tags,
          connections, messages and event photos, within 30 days. If you don't use your account for 2 years, we will email you and
          then delete it.
        </P>

        <H2>Your rights</H2>
        <P>
          You can ask to see, correct, download or delete your data, or withdraw your consent, by emailing <Mail />. We
          reply within one month. You can also complain to Portugal's data protection authority, the CNPD, at{' '}
          <a
            href="https://www.cnpd.pt"
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary-text underline underline-offset-2 hover:text-primary-hover"
          >
            cnpd.pt
          </a>
          .
        </P>

        <H2>Cookies and local storage</H2>
        <P>
          SYNC uses no tracking or advertising cookies, and Vercel Analytics works without cookies. Your browser's local
          storage keeps you signed in, remembers your choices in the app and holds the things listed above that stay on
          your device.
        </P>

        <H2>Changes to this policy</H2>
        <P>If we change this policy, we will update the date at the top and tell you in the app or by email.</P>
      </article>
    </div>
  </main>
);

export default Privacy;
