type Toast = (opts: { title: string; description?: string }) => unknown;

export const INVITE_TEXT = "I'm using SYNC to find my people in Porto. Join me:";

/** The link a member shares to bring a friend to SYNC: the home page of the address they're on. */
export const inviteUrl = (origin: string) => `${origin.replace(/\/+$/, '')}/`;

/** Opens the phone's share sheet (WhatsApp, Messages, Instagram...), or copies the invite where there is none. */
export async function inviteToSync(toast: Toast) {
  const url = inviteUrl(window.location.origin);
  try {
    if (navigator.share) {
      await navigator.share({ title: 'SYNC', text: INVITE_TEXT, url });
      return;
    }
    await navigator.clipboard.writeText(`${INVITE_TEXT} ${url}`);
    toast({ title: 'Invite copied', description: 'Paste it to a friend.' });
  } catch {
    // Share sheet dismissed.
  }
}
