import { ChevronRight, Globe } from 'lucide-react';
import { InstagramIcon } from './SocialLinkIcons';

interface Props {
  name: string;
  bio?: string | null;
  /** "6 upcoming dates · Every Saturday" or "No upcoming events right now". */
  dates?: string | null;
  neighbourhood?: string | null;
  /** Each of these is left out of the card until it has been added in /curate. */
  logoUrl?: string | null;
  photoUrl?: string | null;
  websiteUrl?: string | null;
  instagram?: string | null;
  /** Among all the partners: no wipe, and the photo, logo and name open the partner with their events. */
  onOpen?: () => void;
  /** Shows "View upcoming dates" under the text. Left out when nothing is coming up. */
  onViewDates?: () => void;
}

/** About a community partner. Once picked, it wipes in from left to right beside their events. */
const PartnerHostCard = ({ name, bio, dates, neighbourhood, logoUrl, photoUrl, websiteUrl, instagram, onOpen, onViewDates }: Props) => {
  const photo = photoUrl && (
    <img src={photoUrl} alt={`${name}: the host or a gathering`} className="block h-48 w-full object-cover" />
  );
  const logo = logoUrl && (
    <img src={logoUrl} alt={`${name} logo`} className="h-14 w-14 shrink-0 rounded-full bg-event-card object-cover" />
  );
  const links = [
    websiteUrl && { href: websiteUrl, label: `${name}'s website`, Icon: Globe },
    instagram && { href: `https://www.instagram.com/${instagram}/`, label: `${name} on Instagram`, Icon: InstagramIcon },
  ].filter(Boolean) as { href: string; label: string; Icon: typeof InstagramIcon }[];

  return (
    <aside
      aria-label={`About ${name}`}
      className={`feed-surface flex h-full flex-col rounded-2xl bg-[#586A66] overflow-hidden text-[#FFF5E8] ${onOpen ? '' : 'animate-wipe-right motion-reduce:animate-none'}`}
    >
      {/* The name is the same button, so keyboards and screen readers only meet it once. */}
      {photo && onOpen ? (
        <button type="button" tabIndex={-1} aria-hidden="true" onClick={onOpen} className="block w-full shrink-0">
          {photo}
        </button>
      ) : (
        photo
      )}
      <div
        className={`flex flex-1 flex-col gap-3 p-6 md:p-8 ${onOpen ? '' : 'animate-host-text motion-reduce:animate-none'}`}
      >
        <p className="text-xs font-semibold text-[#ECE7DC]">About the host</p>
        <h3 className="text-xl md:text-2xl font-semibold leading-tight">
          {onOpen ? (
            <button
              type="button"
              onClick={onOpen}
              aria-label={`${name}: see their events`}
              className="-my-2 flex items-center gap-3 py-2 text-left hover:underline"
            >
              {logo}
              <span>
                {/* The last word and the arrow wrap together. */}
                {name.split(' ').slice(0, -1).map(word => `${word} `)}
                <span className="whitespace-nowrap">
                  {name.split(' ').at(-1)}
                  <ChevronRight aria-hidden="true" className="ml-1 inline h-5 w-5 align-[-0.15em]" />
                </span>
              </span>
            </button>
          ) : (
            <span className="flex items-center gap-3">
              {logo}
              <span>{name}</span>
            </span>
          )}
        </h3>
        {bio && <p className="text-sm md:text-[15px] leading-relaxed whitespace-pre-line">{bio}</p>}
        {(dates || neighbourhood) && (
          <div className="flex flex-col gap-1 text-sm font-medium text-[#ECE7DC]">
            {dates && <p>{dates}</p>}
            {neighbourhood && <p>Where: {neighbourhood}</p>}
          </div>
        )}
        {onViewDates && (
          <button
            type="button"
            onClick={onViewDates}
            aria-label={`View upcoming dates: ${name}`}
            className="mt-2 mb-3 h-11 self-start rounded-full bg-[#FFF5E8] px-5 text-sm font-semibold text-primary-text transition-colors hover:bg-white"
          >
            View upcoming dates
          </button>
        )}
        {links.length > 0 && (
          <div className="-mx-3 -mb-3 mt-auto flex">
            {links.map(({ href, label, Icon }) => (
              <a
                key={href}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${label} (opens in a new window)`}
                title={label}
                className="flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-white/10"
              >
                <Icon className="h-5 w-5" />
              </a>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};

export default PartnerHostCard;
