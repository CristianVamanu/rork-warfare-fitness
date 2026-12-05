import { describe, it, expect } from 'vitest';
import { confirmedGrantsFor, parseConfirmed, withConfirmed, confirmedFromRecord, setConfirmedMembership, confirmedMembership, clearConfirmedMembership, CONFIRMED_TTL_MS, type Confirmed } from './confirmedMembership';
import { hasActiveSubscription } from './membership';

const NOW = 1_800_000_000_000;
const conf = (over: Partial<Confirmed> = {}): Confirmed => ({ uid: 'u1', field: 'membership', record: { status: 'active', expiresAtMs: NOW + 86_400_000, source: 'google_play', store: 'app_store' }, at: NOW, ...over });

describe('parseConfirmed', () => {
  it('accepts only an active record', () => {
    expect(parseConfirmed({ status: 'active', expiresAtMs: 5 })).toEqual({ status: 'active', expiresAtMs: 5 });
    expect(parseConfirmed({ status: 'none' })).toBeNull();
    expect(parseConfirmed(null)).toBeNull();
    expect(parseConfirmed('active')).toBeNull();
  });
  it('drops fields of the wrong type', () => {
    expect(parseConfirmed({ status: 'active', expiresAtMs: 'soon', planId: 7, inStoreTrial: 'yes', role: 'admin' })).toEqual({ status: 'active' });
  });
});

describe('withConfirmed', () => {
  const profile = { displayName: 'Ann', membership: { status: 'none', stripeSubscriptionId: 'old' } };
  it('lays the confirmed record over a profile that does not show access yet', () => {
    const p = withConfirmed(profile, 'u1', conf(), false, NOW + 1000)!;
    expect(hasActiveSubscription(p as never)).toBe(true);
    expect((p.membership as { store?: string }).store).toBe('app_store');
    expect(p.displayName).toBe('Ann');
  });
  it('leaves the live profile alone once it shows access itself', () => {
    expect(withConfirmed(profile, 'u1', conf(), true, NOW)).toBe(profile);
  });
  it('is never used for a different account', () => {
    expect(withConfirmed(profile, 'u2', conf(), false, NOW)).toBe(profile);
    expect(withConfirmed(profile, null, conf(), false, NOW)).toBe(profile);
  });
  it('stops being used after its time limit, or once the record itself has run out', () => {
    expect(withConfirmed(profile, 'u1', conf(), false, NOW + CONFIRMED_TTL_MS + 1)).toBe(profile);
    expect(withConfirmed(profile, 'u1', conf({ record: { status: 'active', expiresAtMs: NOW - 1 } }), false, NOW)).toBe(profile);
  });
  it('a record with no end date grants', () => {
    const p = withConfirmed(profile, 'u1', conf({ record: { status: 'active' } }), false, NOW)!;
    expect(hasActiveSubscription(p as never)).toBe(true);
  });
  it('can confirm coaching without touching membership', () => {
    const p = withConfirmed(profile, 'u1', conf({ field: 'coaching' }), false, NOW)! as typeof profile & { coaching?: { status?: string } };
    expect(p.coaching?.status).toBe('active');
    expect(p.membership).toBe(profile.membership);
  });
});

describe('confirmedFromRecord', () => {
  it('reads a stored record, whatever shape its date is in', () => {
    expect(confirmedFromRecord({ status: 'active', expiresAt: new Date(5000), source: 'stripe' })).toEqual({ status: 'active', expiresAtMs: 5000, source: 'stripe' });
    expect(confirmedFromRecord({ status: 'active', expiresAt: { toMillis: () => 7000 } })?.expiresAtMs).toBe(7000);
    expect(confirmedFromRecord({ status: 'active' })).toEqual({ status: 'active' });
    expect(confirmedFromRecord({ status: 'none', expiresAt: new Date(5000) })).toBeNull();
  });
});

describe('store', () => {
  it('keeps only a usable record and can be cleared', () => {
    clearConfirmedMembership();
    setConfirmedMembership('u1', { status: 'none' });
    expect(confirmedMembership()).toBeNull();
    setConfirmedMembership('u1', { status: 'active', expiresAtMs: 9 }, 'membership', 42);
    expect(confirmedMembership()).toEqual({ uid: 'u1', field: 'membership', record: { status: 'active', expiresAtMs: 9 }, at: 42 });
    expect(confirmedGrantsFor('u1', 43)).toBe(false); // the record ran out at 9
    setConfirmedMembership('u1', { status: 'active', expiresAtMs: NOW + 1000 }, 'membership', NOW);
    expect(confirmedGrantsFor('u1', NOW + 1)).toBe(true);
    expect(confirmedGrantsFor('u2', NOW + 1)).toBe(false);
    expect(confirmedGrantsFor('u1', NOW + CONFIRMED_TTL_MS + 1)).toBe(false);
    clearConfirmedMembership();
    expect(confirmedMembership()).toBeNull();
    expect(confirmedGrantsFor('u1', NOW)).toBe(false);
  });
});
