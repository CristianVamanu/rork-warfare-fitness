import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * The store subscription ends (EXPIRATION) for an account that may also hold
 * a card subscription. Everything outside the decision is stubbed.
 */
function deepMerge(cur: Record<string, unknown>, data: Record<string, unknown>): Record<string, unknown> {
  const out = { ...cur };
  for (const [k, v] of Object.entries(data)) {
    const plain = v && typeof v === 'object' && !(v instanceof Date) && (v as object).constructor === Object;
    out[k] = plain ? deepMerge((out[k] as Record<string, unknown>) ?? {}, v as Record<string, unknown>) : v;
  }
  return out;
}
function makeDb() {
  const docs = new Map<string, Record<string, unknown>>();
  const make = (path: string) => ({
    get: async () => ({ exists: docs.has(path), data: () => docs.get(path) }),
    set: async (data: Record<string, unknown>, opts?: { merge?: boolean }) => { docs.set(path, opts?.merge ? deepMerge(docs.get(path) ?? {}, data) : { ...data }); },
    update: async () => {},
  });
  return {
    docs,
    collection: (c: string) => ({ doc: (d: string) => make(`${c}/${d}`) }),
    runTransaction: async <T,>(fn: (tx: unknown) => Promise<T>): Promise<T> => fn({
      get: (ref: { get: () => Promise<unknown> }) => ref.get(),
      set: (ref: { set: (d: Record<string, unknown>, o?: { merge?: boolean }) => Promise<void> }, d: Record<string, unknown>, o?: { merge?: boolean }) => { void ref.set(d, o); },
    }),
  };
}

let db = makeDb();
let cardSub: { id: string; status: string; current_period_end: number; metadata: Record<string, string>; cancel_at_period_end: boolean } | Error;

vi.mock('@/lib/firebase-admin', () => ({ getAdminApp: () => ({}), getAdminDb: () => db }));
vi.mock('@/lib/stripe', () => ({ getStripe: async () => ({ subscriptions: { retrieve: async () => { if (cardSub instanceof Error) throw cardSub; return cardSub; } } }) }));
vi.mock('@/lib/finance/sync', () => ({ recordStoreEvent: async () => {} }));
vi.mock('@/lib/referralReward', () => ({ grantReferralReward: async () => {}, applyPendingPlayDays: async () => {}, revenueCatDeferrer: () => null, playMonthlyCents: () => null }));
vi.mock('@/lib/partnersServer', () => ({ recordPlayCommission: async () => {}, recordClawback: async () => {} }));

import { POST } from './route';

const USER = 'users/u1';
const expire = () => new Request('https://x/api/revenuecat/webhook', {
  method: 'POST', headers: { authorization: 'Bearer s3cret', 'content-type': 'application/json' },
  body: JSON.stringify({ event: { type: 'EXPIRATION', id: 'e1', app_user_id: 'u1', product_id: 'pro_monthly', entitlement_ids: ['warfare_fitness_pro'], event_timestamp_ms: Date.now(), store: 'PLAY_STORE' } }),
}) as unknown as Parameters<typeof POST>[0];
const membership = () => (db.docs.get(USER)?.membership ?? {}) as Record<string, unknown>;

beforeEach(() => {
  process.env.REVENUECAT_WEBHOOK_AUTH = 's3cret';
  db = makeDb();
  cardSub = { id: 'sub_1', status: 'active', current_period_end: 1893456000, metadata: { planId: 'vanguard', planName: 'Vanguard' }, cancel_at_period_end: false };
});

describe('RevenueCat EXPIRATION', () => {
  it('ends a membership the stores were paying for', async () => {
    db.docs.set(USER, { membership: { status: 'active', source: 'google_play' } });
    const res = await POST(expire());
    expect(res.status).toBe(200);
    expect(membership().status).toBe('none');
  });

  it('goes back to a card subscription that is still alive instead of ending the membership', async () => {
    db.docs.set(USER, { membership: { status: 'active', source: 'google_play', stripeSubscriptionId: 'sub_1', inStoreTrial: true } });
    await POST(expire());
    const m = membership();
    expect(m.status).toBe('active');
    expect(m.source).toBe('stripe');
    expect(m.planId).toBe('vanguard');
    expect(m.expiresAt).toBeInstanceOf(Date);
    expect(m.inStoreTrial).toBe(false);
  });

  it('ends it when the old card subscription is cancelled', async () => {
    cardSub = { id: 'sub_1', status: 'canceled', current_period_end: 1, metadata: {}, cancel_at_period_end: false };
    db.docs.set(USER, { membership: { status: 'active', source: 'google_play', stripeSubscriptionId: 'sub_1' } });
    await POST(expire());
    expect(membership().status).toBe('none');
  });

  it('asks to be sent the event again when Stripe cannot be reached, changing nothing', async () => {
    cardSub = new Error('connection reset');
    db.docs.set(USER, { membership: { status: 'active', source: 'google_play', stripeSubscriptionId: 'sub_1' } });
    const res = await POST(expire());
    expect(res.status).toBe(500);
    expect(membership().status).toBe('active');
  });

  it('ends it when the card subscription no longer exists', async () => {
    cardSub = Object.assign(new Error('No such subscription'), { code: 'resource_missing' });
    db.docs.set(USER, { membership: { status: 'active', source: 'google_play', stripeSubscriptionId: 'sub_gone' } });
    await POST(expire());
    expect(membership().status).toBe('none');
  });

  it('leaves a membership paid by card alone', async () => {
    db.docs.set(USER, { membership: { status: 'active', source: 'stripe', stripeSubscriptionId: 'sub_1' } });
    await POST(expire());
    expect(membership().status).toBe('active');
    expect(membership().source).toBe('stripe');
  });

  it('refuses a call without the shared secret', async () => {
    const res = await POST(new Request('https://x/api/revenuecat/webhook', { method: 'POST', body: '{}' }) as unknown as Parameters<typeof POST>[0]);
    expect(res.status).toBe(401);
  });
});
