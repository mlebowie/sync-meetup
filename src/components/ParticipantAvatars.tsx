import { Participant } from '@/types/event';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

interface ParticipantAvatarsProps {
  participants: Participant[];
  maxVisible?: number;
  /** Overrides avatar size and ring (default: 32px with a card-coloured ring). */
  avatarClassName?: string;
  onParticipantClick?: (participant: Participant) => void;
}

const ParticipantAvatars = ({
  participants,
  maxVisible = 4,
  avatarClassName,
  onParticipantClick,
}: ParticipantAvatarsProps) => {
  const visibleParticipants = participants.slice(0, maxVisible);

  return (
    <div className="flex items-center">
      <div className="flex -space-x-2">
        {visibleParticipants.map((participant, index) => (
          <Tooltip key={participant.id}>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onParticipantClick?.(participant);
                }}
                className={`relative ${avatarClassName ?? "w-8 h-8 border-2 border-card"} rounded-full overflow-hidden transition-transform hover:scale-110 hover:z-10 cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary`}
                style={{ zIndex: maxVisible - index }}
                aria-label={`View ${participant.name}'s profile`}
              >
                <img
                  src={participant.avatar}
                  alt={participant.name}
                  // Google account photos refuse to load when the page sends a referrer.
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </button>
            </TooltipTrigger>
            <TooltipContent>
              <p className="font-medium">{participant.name}</p>
              <p className="text-xs text-muted-foreground">Click to view profile</p>
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
    </div>
  );
};

export default ParticipantAvatars;
