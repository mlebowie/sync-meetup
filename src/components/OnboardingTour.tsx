import { ReactNode, useEffect, useRef, useState } from 'react';
import { Calendar, MapPin, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { primaryCta, revealDelay, revealItem, secondaryLink } from '@/lib/ctaStyles';
import { cn } from '@/lib/utils';

export const TOUR_LENGTH = 6;

interface Props {
  index: number;
  onIndex: (index: number) => void;
  onDone: () => void;
}

// Example people and event, only shown here. Nothing in the tour is saved or sent.
const PEOPLE = [
  { name: 'Marta', tint: 'bg-[#F6E2CF]' },
  { name: 'João', tint: 'bg-[#DDE4E1]' },
  { name: 'Lena', tint: 'bg-blush' },
  { name: 'Tom', tint: 'bg-[#ECE7DC]' },
  { name: 'Aisha', tint: 'bg-[#F6E2CF]' },
  { name: 'Diego', tint: 'bg-[#DDE4E1]' },
];

const Face = ({ name, tint, className }: { name: string; tint: string; className?: string }) => (
  <span aria-hidden="true" className={cn('flex shrink-0 items-center justify-center rounded-full font-semibold text-primary-text', tint, className)}>
    {name[0]}
  </span>
);

const ExampleEvent = ({ children }: { children?: ReactNode }) => (
  <div className="rounded-[20px] bg-event-card p-5 text-left shadow-card">
    <p className="text-xs font-semibold text-sage-deep">Example event</p>
    <p className="mt-1 text-[17px] font-semibold text-primary-text">Pottery for beginners</p>
    <p className="mt-3 flex items-center gap-2 text-sm text-sage-deep"><Calendar className="h-4 w-4" aria-hidden="true" />Saturday, 16:00 · €15</p>
    <p className="mt-1.5 flex items-center gap-2 text-sm text-sage-deep"><MapPin className="h-4 w-4" aria-hidden="true" />Bonfim, Porto</p>
    {children}
  </div>
);

/**
 * The last part of onboarding: one event from ticket to chat, on small working copies of the real
 * screens. Each screen has one main button, the same one people will press in the app.
 */
const OnboardingTour = ({ index, onIndex, onDone }: Props) => {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [rating, setRating] = useState<string>();
  const [tagged, setTagged] = useState<string[]>(['Marta', 'João']);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [index]);

  const next = () => onIndex(index + 1);
  const toggleTag = (name: string) =>
    setTagged(prev => (prev.includes(name) ? prev.filter(n => n !== name) : prev.length < 3 ? [...prev, name] : prev));
  const chatWith = PEOPLE.find(p => p.name === tagged[0]) ?? PEOPLE[0];

  const screens: { title: string; text: string; body: ReactNode }[] = [
    {
      title: 'Get your ticket',
      text: 'For paid events, Get tickets opens the ticket site. Free events only need one tap on Register.',
      body: (
        <ExampleEvent>
          <Button type="button" onClick={next} className={cn(primaryCta, 'mt-5')}>Get tickets</Button>
        </ExampleEvent>
      ),
    },
    {
      title: "Come back and say you're going",
      text: "Once you've paid, return to SYNC and tap I'm going.",
      body: (
        <ExampleEvent>
          <div className="mt-5 rounded-xl border border-sage bg-sage/20 px-4 py-4">
            <p className="text-base font-semibold text-foreground">Got your ticket?</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Mark yourself as going to join the group chat and see who else will be there.
            </p>
            <Button type="button" onClick={next} className={cn(primaryCta, 'mt-4')}>I'm going</Button>
          </div>
        </ExampleEvent>
      ),
    },
    {
      title: 'Show up in person',
      text: 'Come on your own or bring a friend. Say hello to a few people while you are there.',
      body: (
        <>
          <ExampleEvent>
            <div className="mt-5 flex items-center gap-3">
              <span className="flex -space-x-2">
                {PEOPLE.slice(0, 4).map(p => <Face key={p.name} {...p} className="h-10 w-10 border-2 border-event-card text-sm" />)}
              </span>
              <span className="text-sm text-sage-deep">You and 5 others</span>
            </div>
          </ExampleEvent>
          <Button type="button" onClick={next} className={cn(primaryCta, 'mt-8')}>Next</Button>
        </>
      ),
    },
    {
      title: 'Rate and review the event',
      text: 'Afterwards, SYNC asks how it went. Your review helps others choose.',
      body: (
        <div className="rounded-[20px] bg-white p-5 text-left shadow-card">
          <p id="tour-rating" className="text-base font-semibold text-foreground">Would you bring a friend next time?</p>
          <div role="group" aria-labelledby="tour-rating" className="mt-4 flex flex-col gap-3">
            {['Definitely', 'Maybe', 'Probably not'].map(label => (
              <button
                key={label}
                type="button"
                aria-pressed={rating === label}
                onClick={() => setRating(label)}
                className={cn(
                  'flex h-12 w-full items-center rounded-full border px-5 text-base transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  rating === label ? 'border-transparent bg-[#9EAFAB]/80 text-[#1F110C]' : 'border-border text-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="mt-3 rounded-2xl border border-border px-5 py-3 text-base text-muted-foreground">Lovely teacher, easy to chat to people.</p>
          <Button type="button" onClick={next} className={cn(primaryCta, 'mt-5')}>Next</Button>
        </div>
      ),
    },
    {
      title: 'Tag up to 3 people',
      text: "Choose who you'd like to see again, within 72 hours. It stays private unless they tag you too.",
      body: (
        <div className="rounded-[20px] bg-white p-5 shadow-card">
          <div role="group" aria-label="Example people" className="grid grid-cols-3 gap-3">
            {PEOPLE.map(p => {
              const on = tagged.includes(p.name);
              return (
                <button
                  key={p.name}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleTag(p.name)}
                  className={cn(
                    'flex flex-col items-center gap-2 rounded-xl p-2 text-sm text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    on && 'bg-[#9EAFAB]/80 text-[#1F110C]',
                  )}
                >
                  <Face {...p} className="h-14 w-14 text-xl" />
                  {p.name}
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-center text-sm text-muted-foreground" aria-live="polite">{tagged.length} of 3 selected</p>
          <Button type="button" onClick={next} disabled={!tagged.length} className={cn(primaryCta, 'mt-4')}>
            {tagged.length === 1 ? 'Tag 1 person' : tagged.length ? `Tag ${tagged.length} people` : 'Tag'}
          </Button>
        </div>
      ),
    },
    {
      title: 'Make plans to meet again',
      text: `${chatWith.name} tagged you too, so your chat is open.`,
      body: (
        <>
          <div className="overflow-hidden rounded-[20px] bg-white text-left shadow-card" role="img" aria-label={`Example chat with ${chatWith.name}, making plans to go to the next pottery class together`}>
            <div className="flex items-center gap-3 border-b px-4 py-3">
              <Face {...chatWith} className="h-9 w-9 text-sm" />
              <div>
                <p className="text-sm font-semibold text-foreground">{chatWith.name}</p>
                <p className="text-xs text-muted-foreground">You met at Pottery for beginners</p>
              </div>
            </div>
            <div className="space-y-2 p-4">
              {[
                { me: false, text: 'Hi! My bowl is still wonky. How about yours?' },
                { me: true, text: 'Same! Are you going to the next class?' },
                { me: false, text: 'Yes, on Saturday. Coffee before?' },
                { me: true, text: 'Perfect, see you at 15:00' },
              ].map((m, i) => (
                <div key={m.text} className={cn('flex', m.me ? 'justify-end' : 'justify-start', revealItem)} style={revealDelay(i)}>
                  <p className={cn('max-w-[78%] rounded-2xl px-3 py-2 text-sm', m.me ? 'bg-primary text-primary-foreground' : 'bg-secondary text-secondary-foreground')}>{m.text}</p>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-muted-foreground">
              Message {chatWith.name}...
              <Send className="h-4 w-4" />
            </div>
          </div>
          <Button type="button" onClick={onDone} className={cn(primaryCta, 'mt-8')}>Find your first event</Button>
        </>
      ),
    },
  ];
  const screen = screens[index];

  return (
    <section key={index} className="mx-auto max-w-md animate-fade-in">
      <div className="mb-7 text-center">
        <h1 ref={headingRef} tabIndex={-1} className="font-display text-[22px] font-light leading-7 tracking-[0.015em] text-foreground focus:outline-none sm:text-4xl">
          {screen.title}
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">{screen.text}</p>
      </div>
      {screen.body}
      <div className="flex justify-center gap-6">
        {index > 0 && <button type="button" onClick={() => onIndex(index - 1)} className={cn(secondaryLink, 'mx-0')}>Back</button>}
        {index < TOUR_LENGTH - 1 && <button type="button" onClick={onDone} className={cn(secondaryLink, 'mx-0')}>Skip</button>}
      </div>
    </section>
  );
};

export default OnboardingTour;
