import { ReactNode } from 'react';

interface Props {
  /** Photos of the partner's next events, soonest first; one card shows behind for each. */
  images: (string | undefined)[];
  children: ReactNode;
}

/** On phones, a host card with the edges of the partner's event cards behind it. Just the host card otherwise. */
const PartnerStack = ({ images, children }: Props) => (
  <div className={`relative h-full md:pr-0 ${['', 'pr-2.5', 'pr-5'][images.length] ?? 'pr-5'}`}>
    {images
      .map((src, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="absolute left-10 overflow-hidden rounded-2xl bg-event-card shadow-card md:hidden"
          style={{ top: 12 * (i + 1), bottom: 12 * (i + 1), right: 10 * (images.length - 1 - i) }}
        >
          {src && <img src={src} alt="" loading="lazy" className="h-40 w-full object-cover" />}
        </div>
      ))
      // The soonest lies closest to the host card.
      .reverse()}
    <div className="relative h-full">{children}</div>
  </div>
);

export default PartnerStack;
