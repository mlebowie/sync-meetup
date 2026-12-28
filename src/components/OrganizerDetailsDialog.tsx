import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from '@/components/ui/carousel';
import { Organizer } from '@/types/event';
import { Star, Calendar, Globe, Linkedin, Mail, Quote } from 'lucide-react';
import { format } from 'date-fns';
import { useMemo } from 'react';
import { useEvents } from '@/context/EventsContext';
import { hostProfileFromEvents } from '@/lib/hostProfile';
import { standInPhoto } from '@/lib/liveEvents';
import { InstagramIcon } from './SocialLinkIcons';

interface Props {
  organizer: Organizer;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const OrganizerDetailsDialog = ({ organizer, open, onOpenChange }: Props) => {
  const { events } = useEvents();
  // Built from the host's own events in SYNC: their categories and their event photos.
  const fromEvents = useMemo(() => hostProfileFromEvents(organizer.name, events), [organizer.name, events]);
  const photos = organizer.photos?.length ? organizer.photos : fromEvents.photos;
  // Real reviews only; none are collected yet.
  const testimonials = organizer.testimonials ?? [];
  // Only the host's own words; no invented bio.
  const bio = organizer.bio?.trim();
  const eventTypes = organizer.eventTypes?.length ? organizer.eventTypes : fromEvents.types;
  const social = organizer.social;
  const links = [
    social?.website && { href: social.website, label: `${organizer.name}'s website`, Icon: Globe },
    social?.instagram && { href: `https://www.instagram.com/${social.instagram}/`, label: `${organizer.name} on Instagram`, Icon: InstagramIcon },
    social?.linkedin && { href: `https://linkedin.com/in/${social.linkedin}`, label: `${organizer.name} on LinkedIn`, Icon: Linkedin },
    social?.email && { href: `mailto:${social.email}`, label: `Email ${organizer.name}`, Icon: Mail },
  ].filter(Boolean) as { href: string; label: string; Icon: typeof InstagramIcon }[];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="max-w-2xl p-0 overflow-hidden max-h-[90vh] flex flex-col">
        <div className="overflow-y-auto">
          {/* Carousel: the host's own event photos only */}
          {photos.length > 0 && (
          <Carousel className="w-full">
            <CarouselContent>
              {photos.map((src, i) => (
                <CarouselItem key={i}>
                  <div className="h-56 sm:h-64 w-full overflow-hidden">
                    <img src={src} alt={`${organizer.name} photo ${i + 1}`} className="w-full h-full object-cover" onError={standInPhoto} />
                  </div>
                </CarouselItem>
              ))}
            </CarouselContent>
            {photos.length > 1 && <CarouselPrevious className="left-2" />}
            {photos.length > 1 && <CarouselNext className="right-2" />}
          </Carousel>
          )}

          <div className="px-6 py-5 space-y-5">
            {/* Header */}
            <div className="flex items-start gap-3">
              {organizer.avatar && (
                <img src={organizer.avatar} alt={organizer.name} className={`w-16 h-16 rounded-full object-cover bg-background relative ring-4 ring-background ${photos.length > 0 ? '-mt-12' : ''}`} />
              )}
              <div className="flex-1 min-w-0">
                <DialogTitle className="text-lg font-light leading-normal tracking-[0.015em] text-foreground">{organizer.name}</DialogTitle>
                <p className="text-xs text-muted-foreground capitalize">
                  {organizer.type === 'company' ? 'Organisation' : 'Host'} · {organizer.location}
                </p>
                {(organizer.reviewCount > 0 || organizer.eventsHosted > 0) && (
                <div className="flex items-center gap-2 mt-1 text-xs">
                  {organizer.reviewCount > 0 && (
                  <span className="flex items-center gap-1">
                    <Star className="h-3.5 w-3.5 fill-yellow-500 text-yellow-500" />
                    <span className="font-semibold text-foreground">{organizer.rating.toFixed(1)}</span>
                    <span className="text-muted-foreground">({organizer.reviewCount} reviews)</span>
                  </span>
                  )}
                  {organizer.reviewCount > 0 && organizer.eventsHosted > 0 && <span className="text-muted-foreground">·</span>}
                  {organizer.eventsHosted > 0 && (
                  <span className="flex items-center gap-1 text-muted-foreground">
                    <Calendar className="h-3.5 w-3.5" />
                    {organizer.eventsHosted} events hosted
                  </span>
                  )}
                </div>
                )}
              </div>
              {links.length > 0 && (
                <div className="-mr-3 -mt-2 flex shrink-0">
                  {links.map(({ href, label, Icon }) => (
                    <a
                      key={href}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${label} (opens in a new window)`}
                      title={label}
                      className="flex h-11 w-11 items-center justify-center rounded-full text-primary-text transition-colors hover:bg-secondary"
                    >
                      <Icon className="h-5 w-5" />
                    </a>
                  ))}
                </div>
              )}
            </div>

            {/* Bio */}
            {bio && (
              <section>
                <h3 className="text-sm font-semibold text-foreground mb-1">About</h3>
                <p className="text-sm text-muted-foreground whitespace-pre-line">{bio}</p>
              </section>
            )}

            {/* Event types */}
            {eventTypes.length > 0 && (
            <section>
              <h3 className="text-sm font-semibold text-foreground mb-2">Types of events</h3>
              <div className="flex flex-wrap gap-1.5">
                {eventTypes.map((t) => (
                  <span key={t} className="px-2 py-1 rounded-full bg-secondary text-xs text-secondary-foreground">{t}</span>
                ))}
              </div>
            </section>
            )}

            {/* Testimonials */}
            <section>
              <h3 className="text-sm font-semibold text-foreground mb-2">Testimonials</h3>
              {testimonials.length === 0 && <p className="text-sm text-muted-foreground">No reviews yet.</p>}
              <div className="space-y-2">
                {testimonials.slice(0, 5).map((t, i) => (
                  <div key={i} className="p-3 rounded-lg border bg-card">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium text-foreground">{t.author}</span>
                      <span className="flex items-center gap-0.5">
                        {Array.from({ length: t.rating }).map((_, j) => (
                          <Star key={j} className="h-3 w-3 fill-yellow-500 text-yellow-500" />
                        ))}
                      </span>
                    </div>
                    <Quote className="h-3.5 w-3.5 text-muted-foreground mb-1" />
                    <p className="text-sm text-foreground">"{t.text}"</p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default OrganizerDetailsDialog;
