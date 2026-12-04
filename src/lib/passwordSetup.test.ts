import { describe, it, expect } from 'vitest';
import { randomPassword, passwordProblem, shouldAskForPassword } from './passwordSetup';

describe('the password a quick sign-up starts with', () => {
  it('is long, different every time, and passes the prompt\'s own check', () => {
    const a = randomPassword(), b = randomPassword();
    expect(a).not.toBe(b);
    expect(a.length).toBe(32);
    expect(passwordProblem(a)).toBeNull();
  });
});

describe('the password a member chooses', () => {
  it('needs 8 characters', () => {
    expect(passwordProblem('1234567')).toMatch(/8/);
    expect(passwordProblem('12345678')).toBeNull();
    expect(passwordProblem('x'.repeat(129))).toMatch(/too long/);
  });
});

describe('when the prompt shows', () => {
  it('only for a profile still waiting for one', () => {
    expect(shouldAskForPassword({ passwordPending: true }, '/dashboard')).toBe(true);
    expect(shouldAskForPassword({}, '/dashboard')).toBe(false);
    expect(shouldAskForPassword({ passwordPending: false }, '/dashboard')).toBe(false);
    expect(shouldAskForPassword(null, '/dashboard')).toBe(false);
  });
  it('never over a workout, a payment screen, the 2FA step or the banned notice', () => {
    for (const p of ['/training/session', '/membership', '/checkout/complete', '/subscription-required', '/verify-2fa', '/banned']) expect(shouldAskForPassword({ passwordPending: true }, p)).toBe(false);
  });
});
