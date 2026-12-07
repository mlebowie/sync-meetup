/**
 * Private (unlisted) events are published but kept out of the feed, search and the community-partner
 * section. The only way in is this link, which the organiser shares in their own channels.
 */
export const privateEventLink = (eventId: string, origin = window.location.origin) =>
  `${origin}/?event=${eventId}`;
