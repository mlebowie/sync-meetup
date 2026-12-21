interface Props {
  name: string;
  bio?: string | null;
  /** "6 upcoming dates · Every Saturday" or "No upcoming events right now". */
  dates: string;
  neighbourhood?: string | null;
}

/** About the partner picked in "Our community partners": wipes in from left to right beside their events. */
const PartnerHostCard = ({ name, bio, dates, neighbourhood }: Props) => (
  <aside
    aria-label={`About ${name}`}
    className="h-full rounded-2xl bg-[#586A66] text-[#FFF5E8] p-6 md:p-8 animate-wipe-right motion-reduce:animate-none"
  >
    <div className="flex flex-col gap-3 animate-host-text motion-reduce:animate-none">
      <p className="text-xs font-semibold text-[#ECE7DC]">About the host</p>
      <h3 className="text-xl md:text-2xl font-semibold leading-tight">{name}</h3>
      {bio && <p className="text-sm md:text-[15px] leading-relaxed whitespace-pre-line">{bio}</p>}
      <div className="flex flex-col gap-1 text-sm font-medium text-[#ECE7DC]">
        <p>{dates}</p>
        {neighbourhood && <p>Where: {neighbourhood}</p>}
      </div>
    </div>
  </aside>
);

export default PartnerHostCard;
