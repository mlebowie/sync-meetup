import { Event } from '@/types/event';

/** No place to show yet: "Location not specified yet", "Location to be revealed", "Online". */
const NO_PLACE = /not specified|to be (revealed|announced|confirmed)|\btb[ac]\b|^online\b/i;
/** Someone's home isn't a place a map knows; only its address is looked up. */
const HOME = /\b(home|house party|private)\b/i;
/** Just the town, with nothing to find in it. */
const TOWN_ONLY = /^(porto|matosinhos|maia|gondomar|vila nova de gaia|portugal|pt|[\s,])+$/i;

/** Google Maps search for an event's venue, or null when there is no exact enough place. */
export const mapUrl = ({ location, venueName }: Pick<Event, 'location' | 'venueName'>): string | null => {
  const address = location?.trim() ?? '';
  const venue = venueName?.trim() ?? '';
  if (NO_PLACE.test(address) || NO_PLACE.test(venue)) return null;
  const home = HOME.test(venue);
  // "Bonfim, Porto" for a private home would only point at the area.
  if (home && !/\d/.test(address)) return null;
  const known = !venue || home || address.toLowerCase().includes(venue.toLowerCase());
  const place = known ? address : [venue, address].filter(Boolean).join(', ');
  if (!place || TOWN_ONLY.test(place)) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
};
