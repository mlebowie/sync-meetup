/** Where the reset email sends people. It must also be in Supabase → Auth → URL Configuration → Redirect URLs. */
export const RESET_PASSWORD_REDIRECT = 'https://sync-meetup.app/reset-password';

export const MIN_PASSWORD_LENGTH = 8;

/** A problem with a new password, in words to show under the form, or null when it is fine. */
export const newPasswordProblem = (password: string, confirm: string): string | null => {
  if (password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (password !== confirm) return "The two passwords don't match.";
  return null;
};

/**
 * Supabase sends people back with the error in the address when a reset link is used up or too old,
 * e.g. #error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired
 */
export const recoveryLinkError = (hash: string, search: string): string | null => {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const query = new URLSearchParams(search);
  const code = params.get('error_code') ?? query.get('error_code');
  const error = params.get('error') ?? query.get('error');
  if (!code && !error) return null;
  return code === 'otp_expired'
    ? 'This reset link has expired or was already used.'
    : 'This reset link is not valid.';
};
