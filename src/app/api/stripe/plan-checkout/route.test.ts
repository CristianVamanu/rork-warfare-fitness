import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * Who may start a checkout. The rule under test: never sell a second
 * subscription to someone who still has one, and never leave someone whose
 * membership has really ended unable to pay.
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
let oldSub: Record<string, unknown> | Error;
let sessionsCreated = 0;

vi.mock('@/lib/firebase-admin', () => ({ getAdminApp: () => ({}), getAdminDb: () => db }));
vi.mock('@/lib/verifyAdmin', () => ({ verifyAuthed: async () => ({ uid: 'u1', emailVerified: true }) }));
vi.mock('@/lib/stripe', () => ({ getStripe: async () => ({
  subscriptions: { retrieve: async () => { if (oldSub instanceof Error) throw oldSub; return oldSub; } },
  coupons: { create: async () => ({ id: 'co_1' }) },
  checkout: { sessions: { create: async () => { sessionsCreated++; return { url: 'https://stripe.test/pay', client_secret: null }; } } },
}) }));
vi.mock('@/lib/stripeCustomer', () => ({ getOrCreateStripeCustomer: async () => 'cus_1' }));
vi.mock('@/lib/stripeProducts', () => ({ getOrCreatePlanProduct: async () => 'prod_1', getOrCreateTrialFeeProduct: async () => 'prod_2' }));
vi.mock('@/lib/partnersServer', () => ({ pendingPartnerFor: async () => null }));

import { POST } from './route';

const USER = 'users/u1';
const DAY = 86_400_000;
const call = () => POST(new Request('https://x/api/stripe/plan-checkout', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userEmail: 'a@b.c', planId: 'vanguard', periodMonths: 1 }),
}) as unknown as Parameters<typeof POST>[0]);
const membership = () => (db.docs.get(USER)?.membership ?? {}) as Record<string, unknown>;

beforeEach(() => {
  db = makeDb(); sessionsCreated = 0;
  db.docs.set('config/membershipPlans', { plans: [{ id: 'vanguard', name: 'Vanguard', active: true, priceMonthly: 19.99, currency: 'USD' }] });
  db.docs.set('config/membership', { enabled: true, trialDays: 7, cardUpFrontTrial: true });
  oldSub = { id: 'sub_old', status: 'canceled', current_period_end: 1, metadata: {}, cancel_at_period_end: false };
});

describe('plan-checkout: who may start a checkout', () => {
  it('someone with no membership gets a checkout', async () => {
    db.docs.set(USER, { email: 'a@b.c' });
    const res = await call();
    expect(res.status).toBe(200);
    expect(sessionsCreated).toBe(1);
  });

  it('a member in date is refused', async () => {
    db.docs.set(USER, { membership: { status: 'active', expiresAt: new Date(Date.now() + 5 * DAY) } });
    const res = await call();
    expect(res.status).toBe(400);
    expect(sessionsCreated).toBe(0);
  });

  it("a record marked active that ran out long ago, whose subscription is cancelled, can pay again", async () => {
    db.docs.set(USER, { membership: { status: 'active', expiresAt: new Date(Date.now() - 20 * DAY), stripeSubscriptionId: 'sub_old' } });
    const res = await call();
    expect(res.status).toBe(200);
    expect(sessionsCreated).toBe(1);
  });

  it('a stale record whose subscription is in fact still alive is put right, not sold a second one', async () => {
    oldSub = { id: 'sub_old', status: 'active', current_period_end: Math.floor((Date.now() + 20 * DAY) / 1000), metadata: { planId: 'vanguard', planName: 'Vanguard' }, cancel_at_period_end: false };
    db.docs.set(USER, { membership: { status: 'active', expiresAt: new Date(Date.now() - 20 * DAY), stripeSubscriptionId: 'sub_old' } });
    const res = await call();
    expect(res.status).toBe(400);
    expect(sessionsCreated).toBe(0);
    expect((membership().expiresAt as Date).getTime()).toBeGreaterThan(Date.now());
  });

  it('when Stripe cannot say whether the old subscription is alive, nothing is sold', async () => {
    oldSub = new Error('connection reset');
    db.docs.set(USER, { membership: { status: 'active', expiresAt: new Date(Date.now() - 20 * DAY), stripeSubscriptionId: 'sub_old' } });
    const res = await call();
    expect(res.status).toBe(503);
    expect(sessionsCreated).toBe(0);
  });

  it('an old subscription that no longer exists in Stripe does not block paying', async () => {
    oldSub = Object.assign(new Error('No such subscription'), { code: 'resource_missing' });
    db.docs.set(USER, { membership: { status: 'active', expiresAt: new Date(Date.now() - 20 * DAY), stripeSubscriptionId: 'sub_old' } });
    const res = await call();
    expect(res.status).toBe(200);
    expect(sessionsCreated).toBe(1);
  });

  it('a stale store-paid record (no card subscription) can pay on the website', async () => {
    db.docs.set(USER, { membership: { status: 'active', source: 'google_play', expiresAt: new Date(Date.now() - 20 * DAY) } });
    const res = await call();
    expect(res.status).toBe(200);
    expect(sessionsCreated).toBe(1);
  });
});
