import { describe, it, expect } from 'vitest';
import { accountStatus } from './accountStatus';

const future = new Date(Date.now() + 20 * 86_400_000);
const past = new Date(Date.now() - 20 * 86_400_000);

describe('accountStatus', () => {
  it('admin grant is not a payment', () => {
    expect(accountStatus({ membership: { status: 'active', grantedBy: 'admin', planName: 'Hero' } }).label).toBe('Granted by admin');
  });
  it('card entered and first period is the trial', () => {
    const began = new Date(Date.now() - 2 * 86_400_000), ends = new Date(began.getTime() + 7 * 86_400_000);
    expect(accountStatus({ membership: { status: 'active', stripeSubscriptionId: 'sub_1', expiresAt: ends }, trialUsedAt: began }).label).toBe('Trial, card entered');
  });
  it('a subscription past its trial is paying', () => {
    expect(accountStatus({ membership: { status: 'active', stripeSubscriptionId: 'sub_1', expiresAt: future }, trialUsedAt: past }).label).toBe('Paying');
  });
  it('a store subscription is paying', () => {
    expect(accountStatus({ membership: { status: 'active', source: 'google_play', expiresAt: future } }).label).toBe('Paying');
  });
  it('active with nothing behind it is flagged', () => {
    expect(accountStatus({ membership: { status: 'active' } }).tone).toBe('warn');
  });
  it('an ended subscription is lapsed', () => {
    expect(accountStatus({ membership: { status: 'none', stripeSubscriptionId: 'sub_1', expiresAt: past } }).label).toBe('Lapsed');
  });
  it('checkout started without a card', () => {
    expect(accountStatus({ checkoutIntent: { planName: 'Vanguard' } }).label).toBe('Left at checkout');
  });
  it('nothing at all is account only', () => {
    expect(accountStatus({ signupPlatform: 'android' }).detail).toContain('Android app');
  });
});
