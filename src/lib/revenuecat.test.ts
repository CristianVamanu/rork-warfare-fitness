import { describe, it, expect } from 'vitest';
import { membershipChangeFor } from './revenuecat';

describe('membershipChangeFor', () => {
  const base = { app_user_id: 'uid1', product_id: 'wf_monthly', expiration_at_ms: 1_800_000_000_000, event_timestamp_ms: 1_700_000_000_500, entitlement_ids: ['premium'] };
  it('grants on purchase and renewal, with the store expiry', () => {
    const c = membershipChangeFor({ ...base, type: 'INITIAL_PURCHASE' }, 'premium');
    expect(c).toMatchObject({ kind: 'grant', uid: 'uid1', cancelAtPeriodEnd: false, eventCreated: 1_700_000_000 });
    expect(c.kind === 'grant' && c.expiresAt?.getTime()).toBe(1_800_000_000_000);
    expect(membershipChangeFor({ ...base, type: 'RENEWAL' }, 'premium').kind).toBe('grant');
  });
  it('keeps access to period end on cancellation, removes it on expiration', () => {
    expect(membershipChangeFor({ ...base, type: 'CANCELLATION' }, 'premium')).toMatchObject({ kind: 'grant', cancelAtPeriodEnd: true });
    expect(membershipChangeFor({ ...base, type: 'EXPIRATION' }, 'premium')).toMatchObject({ kind: 'revoke', uid: 'uid1' });
  });
  it('ignores anonymous users, test events and other entitlements', () => {
    expect(membershipChangeFor({ ...base, type: 'INITIAL_PURCHASE', app_user_id: '$RCAnonymousID:abc' }, 'premium').kind).toBe('ignore');
    expect(membershipChangeFor({ ...base, type: 'TEST' }, 'premium').kind).toBe('ignore');
    expect(membershipChangeFor({ ...base, type: 'INITIAL_PURCHASE', entitlement_ids: ['other'] }, 'premium').kind).toBe('ignore');
    expect(membershipChangeFor({ ...base, type: 'BILLING_ISSUE' }, 'premium').kind).toBe('ignore');
  });
});

import { transferFor } from './revenuecat';

describe('store edge cases', () => {
  const base = { product_id: 'wf_monthly', expiration_at_ms: 1_800_000_000_000, event_timestamp_ms: 1_700_000_000_500, entitlement_ids: ['premium'] };
  it('finds the account among the aliases when the event names the anonymous id', () => {
    const c = membershipChangeFor({ ...base, type: 'INITIAL_PURCHASE', app_user_id: '$RCAnonymousID:abc', aliases: ['$RCAnonymousID:abc', 'uid9'] }, 'premium');
    expect(c).toMatchObject({ kind: 'grant', uid: 'uid9' });
    expect(membershipChangeFor({ ...base, type: 'INITIAL_PURCHASE', app_user_id: 'uid1', aliases: ['uid9'] }, 'premium')).toMatchObject({ uid: 'uid1' });
  });
  it('reads a transfer between accounts, dropping anonymous ids', () => {
    expect(transferFor({ type: 'TRANSFER', transferred_from: ['old', '$RCAnonymousID:x'], transferred_to: ['new'], event_timestamp_ms: 1_700_000_000_500 }))
      .toEqual({ from: ['old'], to: ['new'], eventCreated: 1_700_000_000 });
    expect(transferFor({ type: 'RENEWAL' })).toBeNull();
    expect(membershipChangeFor({ type: 'TRANSFER', transferred_to: ['new'] }, 'premium').kind).toBe('ignore');
  });
});
