import { ChevronRight } from 'lucide-react';


interface Props {
  name: string;
  bio?: string | null;
  /** "6 upcoming dates · Every Saturday" or "No upcoming events right now". */
  dates: string;
  neighbourhood?: string | null;
  /** Each is left out of the card until it has been added in /curate. */
  logoUrl?: string | null;
  photoUrl?: string | null;
  /** Milliseconds before it wipes in, so the card it covers is seen first. */
  delay?: number;
  /** Among all the partners: no wipe, and the name opens the partner with their events. */
  onOpen?: () => void;
}

/** About the partner picked in "Our community partners": wipes in from left to right beside their events. */
const PartnerHostCard = ({ name, bio, dates, neighbourhood, logoUrl, photoUrl, delay = 0, onOpen }: Props) => (
  <aside
    aria-label={`About ${name}`}
    className={`h-full rounded-2xl bg-[#586A66] overflow-hidden text-[#FFF5E8] ${onOpen ? '' : 'animate-wipe-right motion-reduce:animate-none'}`}
    style={delay ? { animationDelay: `${delay}ms` } : undefined}
  >
    {photoUrl && (
      <img src={photoUrl} alt={`${name}: the host or a gathering`} className="block h-48 w-full object-cover" />
    )}
    <div
      className={`flex flex-col gap-3 p-6 md:p-8 ${onOpen ? '' : 'animate-host-text motion-reduce:animate-none'}`}
      style={delay ? { animationDelay: `${delay + 300}ms` } : undefined}
    >
      <p className="text-xs font-semibold text-[#ECE7DC]">About the host</p>
      <h3 className="text-xl md:text-2xl font-semibold leading-tight">
        {onOpen ? (
          <button
            type="button"
            onClick={onOpen}
            aria-label={`${name}: see their events`}
            className="-my-2 inline-flex items-center gap-1 py-2 text-left hover:underline"
          >
            {name}
            <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0" />
          </button>
        ) : (
          name
        )}
      </h3>
      {/* On cream, so dark logos stay readable on the sage card. */}
      {logoUrl && (
        <img
          src={logoUrl}
          alt={`${name} logo`}
          className="h-12 max-w-40 self-start rounded-lg bg-event-card object-contain px-3 py-1.5"
        />
      )}
      {bio && <p className="text-sm md:text-[15px] leading-relaxed whitespace-pre-line">{bio}</p>}
      <div className="flex flex-col gap-1 text-sm font-medium text-[#ECE7DC]">
        <p>{dates}</p>
        {neighbourhood && <p>Where: {neighbourhood}</p>}
      </div>
    </div>
  </aside>
);

export default PartnerHostCard;
