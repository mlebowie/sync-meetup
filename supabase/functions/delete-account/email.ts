// The delete-account emails' wording. Kept apart from index.ts so it can be tested without Deno.
// Copy rules: UK spelling, sentence case, no exclamation marks, no em dashes, "SYNC" in capitals.

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const shell = (paragraphs: string[], button?: { label: string; url: string }, footer?: string) => `<!doctype html><html><body style="margin:0;background:#FCFAF3;font-family:Helvetica,Arial,sans-serif;color:#1F110C">
<div style="max-width:480px;margin:0 auto;padding:32px 24px">
${paragraphs.map(p => `<p style="font-size:16px;line-height:24px;margin:0 0 16px">${escapeHtml(p)}</p>`).join('\n')}
${button ? `<p style="margin:24px 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;background:#C1694F;color:#ffffff;text-decoration:none;font-size:16px;padding:12px 28px;border-radius:999px">${escapeHtml(button.label)}</a></p>` : ''}
${footer ? `<p style="font-size:12px;line-height:18px;color:#6B5E57;margin:32px 0 0">${escapeHtml(footer)}</p>` : ''}
</div></body></html>`;

/** Hours the emailed link stays valid. */
export const LINK_HOURS = 24;

/** Second confirmation: the link that leads to the final "Delete my account" button. */
export function buildConfirmEmail(firstName: string | null, confirmUrl: string) {
  const greeting = (firstName ?? '').trim() ? `Hi ${(firstName ?? '').trim()},` : 'Hi,';
  const subject = 'Confirm you want to delete your SYNC account';
  const lines = [
    greeting,
    'You asked to delete your SYNC account. To make sure it was you, open the link below and confirm.',
    `Deleting removes your profile, your connections and chats, and the events you registered for. It can't be undone. The link works for ${LINK_HOURS} hours.`,
  ];
  const footer = "If you didn't ask for this, ignore this email and your account stays as it is.";
  const text = [...lines.flatMap(l => [l, '']), `Confirm deletion: ${confirmUrl}`, '', footer].join('\n');
  const html = shell(lines, { label: 'Confirm deletion', url: confirmUrl }, footer);
  return { subject, text, html };
}

/** Sent after the account is gone, so the member has a record. */
export function buildDeletedEmail(firstName: string | null, appUrl: string) {
  const greeting = (firstName ?? '').trim() ? `Hi ${(firstName ?? '').trim()},` : 'Hi,';
  const subject = 'Your SYNC account has been deleted';
  const lines = [
    greeting,
    'Your SYNC account and everything in it have been deleted. Thank you for being part of SYNC.',
    `If you ever want to come back, you're welcome to sign up again at ${appUrl}.`,
  ];
  const text = lines.join('\n\n');
  const html = shell(lines);
  return { subject, text, html };
}
