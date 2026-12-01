import { describe, expect, it } from 'vitest';
import { newPasswordProblem, recoveryLinkError, RESET_PASSWORD_REDIRECT } from '@/lib/passwordReset';

describe('password reset', () => {
  it('sends people to the reset page on sync-meetup.app', () => {
    expect(RESET_PASSWORD_REDIRECT).toBe('https://sync-meetup.app/reset-password');
  });

  it('needs at least 8 characters, typed the same twice', () => {
    expect(newPasswordProblem('short', 'short')).toBe('Use at least 8 characters.');
    expect(newPasswordProblem('longenough', 'longenouhg')).toBe("The two passwords don't match.");
    expect(newPasswordProblem('longenough', 'longenough')).toBeNull();
  });

  it('spots an expired or broken reset link', () => {
    expect(recoveryLinkError('#error=access_denied&error_code=otp_expired&error_description=x', '')).toBe(
      'This reset link has expired or was already used.',
    );
    expect(recoveryLinkError('', '?error=server_error')).toBe('This reset link is not valid.');
    expect(recoveryLinkError('#access_token=abc&type=recovery', '')).toBeNull();
  });
});
