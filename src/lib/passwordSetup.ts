/**
 * Passwords at sign-up. The reveal screen asks for one before any payment.
 * For a short time on 4 Dec 2026 it did not: accounts made then started with
 * a random password and carry `passwordPending`, and SetPasswordPrompt asks
 * them for their own once inside. That prompt stays for those accounts.
 */

/** A password no one will type: 32 random characters, more than Firebase's minimum. */
export function randomPassword(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  // Letters of both cases and a symbol, for any password-strength policy on the project.
  return `Wf!${out.slice(0, 29)}`;
}

/** What the prompt accepts, and what to tell the member when it does not. */
export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return 'Use at least 8 characters.';
  if (pw.length > 128) return 'That is too long. Use 128 characters or fewer.';
  return null;
}

/** Whether to ask this profile for a password now. */
export function shouldAskForPassword(profile: { passwordPending?: boolean } | null | undefined, pathname: string): boolean {
  if (!profile?.passwordPending) return false;
  // Never over a workout in progress, the 2FA step or the banned notice, and
  // never in the way of paying.
  return !['/training/session', '/membership', '/checkout', '/subscription-required'].some((p) => pathname.startsWith(p))
    && pathname !== '/verify-2fa' && pathname !== '/banned';
}
