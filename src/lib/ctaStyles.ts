// One primary call-to-action style (body-size, regular weight) for log in, sign up and onboarding, so every
// screen's main button has the same colour, type and width. Full width up to the
// log-in column (max-w-md), centred, so it lines up with the forms above it.
export const primaryCta =
  'mx-auto flex h-12 w-full max-w-md px-6 text-base font-normal bg-[#C1694F] text-[#1F110C] shadow-none hover:bg-primary-hover disabled:opacity-40';

// Form fields in the same shape as the primary button: 48px tall, fully rounded, roomy padding.
export const pillField = 'mt-1.5 h-12 rounded-full px-5';

// The one secondary action on a screen: a text link centred under the primary button. Medium weight in SYNC's
// darker terracotta (#974B35: 6:1 on cream; the brand #C1694F is too light for text this size), no underline.
export const secondaryLink =
  'mx-auto mt-3 flex min-h-11 items-center rounded px-3 text-base font-medium text-[#974B35] hover:text-[#7A3C2A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

// A secondary call to action as a button: terracotta outline pill, the same look as "View more" on event cards.
// On its own line, centred.
export const secondaryCta =
  'mx-auto mt-3 flex h-11 w-fit items-center justify-center rounded-full border border-primary-text bg-transparent px-6 text-sm font-medium text-primary-text hover:bg-primary-text/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

// Gentle reveal for short lists of text: each item fades and rises in, one after another. Use with
// revealDelay(i) on each item. People who reduce motion see the list straight away.
export const revealItem = 'opacity-0 animate-fade-in motion-reduce:animate-none motion-reduce:opacity-100';
export const revealDelay = (index: number, stepSeconds = 0.3) => ({ animationDelay: `${0.15 + index * stepSeconds}s` });
