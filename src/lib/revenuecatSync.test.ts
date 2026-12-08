import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';
import { syncStoreMembership, storeStateFrom, decideSync, storeRecordNeedsCheck, ORDERING_MARGIN_SECONDS, type RcCustomerBody } from './revenuecatSync';
import { setSubscriptionStatus } from './stripeMembership';
import { subscriptionGrantsAccess } from './membership';

// ── A small in-memory Firestore: enough for the sync and for the webhook's writer ──

const NOW = Date.parse('2026-12-04T18:00:00Z');
const DAY = 86_400_000;
// The access rule reads the real clock, so the clock is pinned to NOW: with a
// fixed date and a live clock, "expires tomorrow" became "expired" the day after.
beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'], now: NOW }); });
afterAll(() => { vi.useRealTimers(); });
const iso = (t: number) => new Date(t).toISOString();

function makeDb() {
  const docs = new Map<string, Record<string, unknown>>();
  let clock = NOW; // every server timestamp is later than the last, as in Firestore
  const resolve = (v: unknown): unknown => {
    const name = (v as { constructor?: { name?: string } })?.constructor?.name ?? '';
    if (/ServerTimestamp/i.test(name)) return new Date((clock += 5));
    if (/Delete/i.test(name)) return undefined;
    return v;
  };
  const merge = (cur: Record<string, unknown>, data: Record<string, unknown>): Record<string, unknown> => {
    const out = { ...cur };
    for (const [k, raw] of Object.entries(data)) {
      const v = resolve(raw);
      if (v === undefined) { delete out[k]; continue; }
      const plain = v && typeof v === 'object' && !(v instanceof Date) && (v as object).constructor === Object;
      out[k] = plain ? merge((out[k] as Record<string, unknown>) ?? {}, v as Record<string, unknown>) : v;
    }
    return out;
  };
  const ref = (path: string) => ({
    path,
    get: async () => ({ exists: docs.has(path), data: () => structuredClone(docs.get(path)) }),
    set: async (data: Record<string, unknown>, o?: { merge?: boolean }) => { docs.set(path, o?.merge ? merge(docs.get(path) ?? {}, data) : merge({}, data)); },
    update: async () => { /* the writer's tidy-up of old dotted fields: nothing to tidy here */ },
  });
  // Transactions run one at a time, as Firestore serialises conflicting ones.
  let chain: Promise<unknown> = Promise.resolve();
  const db = {
    collection: (c: string) => ({ doc: (id: string) => ref(`${c}/${id}`) }),
    runTransaction: <T,>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      const run = chain.then(() => fn({
        get: (r: ReturnType<typeof ref>) => r.get(),
        set: (r: ReturnType<typeof ref>, data: Record<string, unknown>, o?: { merge?: boolean }) => { void r.set(data, o); },
      }));
      chain = run.catch(() => {});
      return run;
    },
  };
  return { db: db as unknown as Firestore, docs, user: (uid: string) => docs.get(`users/${uid}`) as Record<string, any> | undefined };
}

// ── RevenueCat GET /v1/subscribers/{id} answers, in the API's own shape ──

type Sub = { store: 'app_store' | 'play_store'; product: string; expires: number; trial?: boolean; unsubscribed?: boolean; billingIssue?: boolean; grace?: number; sandbox?: boolean };
function customer(sub?: Sub, entitlement = 'warfare_fitness_pro'): RcCustomerBody {
  if (!sub) return { request_date: iso(NOW), subscriber: { entitlements: {}, subscriptions: {} } };
  return {
    request_date: iso(NOW),
    subscriber: {
      entitlements: { [entitlement]: { expires_date: iso(sub.expires), grace_period_expires_date: sub.grace ? iso(sub.grace) : null, product_identifier: sub.product, purchase_date: iso(NOW - DAY) } },
      subscriptions: { [sub.product]: {
        expires_date: iso(sub.expires), grace_period_expires_date: sub.grace ? iso(sub.grace) : null, store: sub.store, is_sandbox: !!sub.sandbox,
        period_type: sub.trial ? 'trial' : 'normal', unsubscribe_detected_at: sub.unsubscribed ? iso(NOW - 3600_000) : null,
        billing_issues_detected_at: sub.billingIssue ? iso(NOW - 3600_000) : null, refunded_at: null,
      } },
    },
  };
}
const answering = (body: RcCustomerBody) => vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch;
const opts = (fetchImpl: typeof fetch) => ({ secret: 'sk_test', fetchImpl, now: () => NOW });
const IOS: Sub = { store: 'app_store', product: 'wf_monthly', expires: NOW + 7 * DAY, trial: true };
const ANDROID: Sub = { store: 'play_store', product: 'wf_monthly', expires: NOW + 30 * DAY };

describe('RevenueCat sync: what the record becomes', () => {
  it('1. an active iOS subscription unlocks the account, as a trial when it is one', async () => {
    const { db, docs, user } = makeDb(); docs.set('users/u1', { email: 'a@b.c' });
    const r = await syncStoreMembership(db, 'u1', opts(answering(customer(IOS))));
    expect(r).toMatchObject({ status: 'active', access: true, changed: true });
    expect(user('u1')!.membership).toMatchObject({ status: 'active', source: 'google_play', store: 'app_store', storeProductId: 'wf_monthly', inStoreTrial: true, cancelAtPeriodEnd: false });
    expect(user('u1')!.membership.expiresAt.getTime()).toBe(IOS.expires);
    expect(user('u1')!.trialUsedAt).toBeInstanceOf(Date); // no second free trial on the website
    expect(subscriptionGrantsAccess(user('u1')!.membership)).toBe(true);
  });

  it('2. an active Android subscription unlocks the account', async () => {
    const { db, docs, user } = makeDb(); docs.set('users/u1', {});
    const r = await syncStoreMembership(db, 'u1', opts(answering(customer(ANDROID))));
    expect(r.access).toBe(true);
    expect(user('u1')!.membership).toMatchObject({ status: 'active', store: 'play_store', inStoreTrial: false });
  });

  it('3. an expired subscription ends a store membership', async () => {
    const { db, docs, user } = makeDb();
    docs.set('users/u1', { membership: { status: 'active', source: 'google_play', store: 'app_store', expiresAt: new Date(NOW - 2 * DAY) } });
    const r = await syncStoreMembership(db, 'u1', opts(answering(customer({ ...IOS, expires: NOW - 2 * DAY }))));
    expect(r).toMatchObject({ status: 'none', access: false, changed: true });
    expect(user('u1')!.membership.status).toBe('none');
  });

  it('4. a cancelled subscription stays active until it runs out, marked as ending', async () => {
    const { db, docs, user } = makeDb(); docs.set('users/u1', {});
    const r = await syncStoreMembership(db, 'u1', opts(answering(customer({ ...ANDROID, unsubscribed: true }))));
    expect(r.access).toBe(true);
    expect(user('u1')!.membership).toMatchObject({ status: 'active', cancelAtPeriodEnd: true });
    expect(user('u1')!.membership.expiresAt.getTime()).toBe(ANDROID.expires);
  });

  it('a billing problem inside the store\'s grace period keeps access to the grace date', async () => {
    const { db, docs, user } = makeDb(); docs.set('users/u1', {});
    const grace = NOW + 5 * DAY;
    await syncStoreMembership(db, 'u1', opts(answering(customer({ ...ANDROID, expires: NOW - DAY, billingIssue: true, grace }))));
    expect(user('u1')!.membership.status).toBe('active');
    expect(user('u1')!.membership.expiresAt.getTime()).toBe(grace);
  });

  it('5. a missed webhook: the account has nothing, RevenueCat has the purchase, the sync grants it', async () => {
    const { db, docs, user } = makeDb(); docs.set('users/u1', { signupPlatform: 'ios' });
    expect(subscriptionGrantsAccess(user('u1')!.membership)).toBe(false);
    const r = await syncStoreMembership(db, 'u1', opts(answering(customer(IOS))));
    expect(r).toMatchObject({ status: 'active', access: true, changed: true });
  });

  it('6. a delayed webhook after the sync: recent news still applies, old news is discarded', async () => {
    const { db, docs, user } = makeDb(); docs.set('users/u1', {});
    await syncStoreMembership(db, 'u1', opts(answering(customer(IOS))));
    const guard = Math.floor(NOW / 1000) - ORDERING_MARGIN_SECONDS;
    expect(user('u1')!.membership.lastEventCreated).toBe(guard);
    // The purchase's own webhook, a few seconds old, arriving late: applied, same result.
    const recent = await setSubscriptionStatus(db, 'u1', 'membership', 'active', new Date(IOS.expires), undefined, undefined, undefined, false, true, Math.floor(NOW / 1000) - 5, 'RevenueCat webhook');
    expect(recent).toBe(true);
    expect(user('u1')!.membership.status).toBe('active');
    // An expiry from a subscription that ended last week, redelivered now: discarded.
    const stale = await setSubscriptionStatus(db, 'u1', 'membership', 'none', undefined, undefined, undefined, undefined, undefined, undefined, Math.floor((NOW - 7 * DAY) / 1000), 'RevenueCat webhook');
    expect(stale).toBe(false);
    expect(user('u1')!.membership.status).toBe('active');
  });

  it('7. RevenueCat unavailable: nothing is written and a member keeps access', async () => {
    const { db, docs, user } = makeDb();
    const before = { membership: { status: 'active', source: 'google_play', expiresAt: new Date(NOW + DAY) } };
    docs.set('users/u1', structuredClone(before));
    for (const f of [
      vi.fn(async () => new Response('down', { status: 503 })),
      vi.fn(async () => { throw new TypeError('fetch failed'); }),
      vi.fn(async () => new Response('<html>', { status: 200 })),
      vi.fn(async () => new Response(JSON.stringify({ message: 'no subscriber here' }), { status: 200 })),
    ]) {
      const r = await syncStoreMembership(db, 'u1', opts(f as unknown as typeof fetch));
      expect(r).toMatchObject({ status: 'unconfirmed', access: true, changed: false });
    }
    expect(user('u1')).toEqual(before);
  });

  it('a missing secret key changes nothing and asks nobody', async () => {
    const { db, docs } = makeDb(); docs.set('users/u1', {});
    const f = answering(customer(IOS));
    const r = await syncStoreMembership(db, 'u1', { secret: '', fetchImpl: f, now: () => NOW });
    expect(r.status).toBe('unconfirmed');
    expect(f).not.toHaveBeenCalled();
  });

  it('an account that does not exist is not looked up in RevenueCat (the lookup would create a customer)', async () => {
    const { db } = makeDb();
    const f = answering(customer(IOS));
    expect((await syncStoreMembership(db, 'ghost', opts(f))).status).toBe('none');
    expect(f).not.toHaveBeenCalled();
  });

  it('asks RevenueCat for exactly the account it was given, with the secret key', async () => {
    const { db, docs } = makeDb(); docs.set('users/u 1/x', {}); docs.set('users/u1', {});
    const f = answering(customer());
    await syncStoreMembership(db, 'u1', opts(f));
    const [url, init] = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0];
    expect(url).toBe('https://api.revenuecat.com/v1/subscribers/u1');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sk_test');
  });

  it('another entitlement on the account does not grant ours', async () => {
    const { db, docs, user } = makeDb(); docs.set('users/u1', {});
    const r = await syncStoreMembership(db, 'u1', opts(answering(customer(IOS, 'some_other_entitlement'))));
    expect(r.access).toBe(false);
    expect(user('u1')!.membership).toBeUndefined();
  });
});

describe('RevenueCat sync: a membership paid by card', () => {
  const stripe = () => ({ membership: { status: 'active', source: 'stripe', stripeSubscriptionId: 'sub_1', planId: 'vanguard', planName: 'Vanguard', expiresAt: new Date(NOW + 20 * DAY) } });

  it('10. is not ended when RevenueCat has no subscription for the account', async () => {
    const { db, docs, user } = makeDb(); docs.set('users/u1', stripe());
    for (const body of [customer(), customer({ ...IOS, expires: NOW - DAY })]) {
      const r = await syncStoreMembership(db, 'u1', opts(answering(body)));
      expect(r).toMatchObject({ access: true, changed: false });
    }
    expect(user('u1')).toEqual(stripe());
  });

  it('10. is not rewritten when a store subscription is also active', async () => {
    const { db, docs, user } = makeDb(); docs.set('users/u1', stripe());
    const r = await syncStoreMembership(db, 'u1', opts(answering(customer(ANDROID))));
    expect(r).toMatchObject({ status: 'active', access: true, changed: false });
    expect(user('u1')).toEqual(stripe());
  });

  it('a membership an admin granted is left alone too', async () => {
    const { db, docs, user } = makeDb();
    const comped = { membership: { status: 'active', grantedBy: 'admin', planId: 'vanguard' } };
    docs.set('users/u1', structuredClone(comped));
    await syncStoreMembership(db, 'u1', opts(answering(customer())));
    expect(user('u1')).toEqual(comped);
  });

  it('a lapsed card membership does not stop a real store purchase from unlocking', async () => {
    const { db, docs, user } = makeDb();
    docs.set('users/u1', { trialUsedAt: new Date(NOW - 90 * DAY), membership: { status: 'none', source: 'stripe', planId: 'conquer', planName: 'Conquer' } });
    await syncStoreMembership(db, 'u1', opts(answering(customer(ANDROID))));
    expect(user('u1')!.membership).toMatchObject({ status: 'active', source: 'google_play' });
    expect(user('u1')!.membership.planId).toBeUndefined(); // full access, not the old plan's locks
  });
});

describe('RevenueCat sync: repeated and concurrent runs', () => {
  it('11. a second identical sync changes nothing', async () => {
    const { db, docs, user } = makeDb(); docs.set('users/u1', {});
    const f = answering(customer(IOS));
    await syncStoreMembership(db, 'u1', opts(f));
    const after = structuredClone(user('u1'));
    const again = await syncStoreMembership(db, 'u1', opts(f));
    expect(again).toMatchObject({ status: 'active', access: true, changed: false, action: 'keep' });
    expect(user('u1')).toEqual(after);
  });

  it('12. two syncs at once end in one consistent record', async () => {
    const { db, docs, user } = makeDb(); docs.set('users/u1', {});
    const slow = vi.fn(async () => { await new Promise((ok) => setTimeout(ok, 15)); return new Response(JSON.stringify(customer(IOS)), { status: 200 }); }) as unknown as typeof fetch;
    const [a, b] = await Promise.all([syncStoreMembership(db, 'u1', opts(slow)), syncStoreMembership(db, 'u1', opts(slow))]);
    expect(a.access && b.access).toBe(true);
    expect([a.changed, b.changed].filter(Boolean)).toHaveLength(1); // one wrote, the other found it done
    expect(user('u1')!.membership).toMatchObject({ status: 'active', store: 'app_store' });
    expect(user('u1')!.membership.expiresAt.getTime()).toBe(IOS.expires);
  });

  it('a webhook that lands while RevenueCat is being asked is not overwritten', async () => {
    const { db, docs, user } = makeDb();
    docs.set('users/u1', { membership: { status: 'active', source: 'google_play', store: 'app_store', expiresAt: new Date(NOW - DAY), lastEventCreated: 1 } });
    let calls = 0;
    // First answer is read just before the renewal; the renewal webhook lands before the sync writes.
    const f = vi.fn(async () => {
      calls++;
      if (calls === 1) {
        await setSubscriptionStatus(db, 'u1', 'membership', 'active', new Date(NOW + 30 * DAY), undefined, undefined, undefined, false, undefined, Math.floor(NOW / 1000), 'RevenueCat webhook');
        return new Response(JSON.stringify(customer({ ...IOS, trial: false, expires: NOW - DAY })), { status: 200 });
      }
      return new Response(JSON.stringify(customer({ ...IOS, trial: false, expires: NOW + 30 * DAY })), { status: 200 });
    }) as unknown as typeof fetch;
    const r = await syncStoreMembership(db, 'u1', opts(f));
    expect(calls).toBe(2); // the stale answer was thrown away and RevenueCat asked again
    expect(r.access).toBe(true);
    expect(user('u1')!.membership.status).toBe('active');
    expect(user('u1')!.membership.expiresAt.getTime()).toBe(NOW + 30 * DAY);
  });

  it('dry run reports what it would do and writes nothing', async () => {
    const { db, docs, user } = makeDb(); docs.set('users/u1', {});
    const r = await syncStoreMembership(db, 'u1', { ...opts(answering(customer(IOS))), dryRun: true });
    expect(r).toMatchObject({ action: 'grant', changed: false });
    expect(user('u1')).toEqual({});
  });
});

describe('reading RevenueCat\'s record', () => {
  it('uses the later of the period end and the grace date', () => {
    const s = storeStateFrom(customer({ ...ANDROID, expires: NOW - DAY, grace: NOW + DAY }), 'warfare_fitness_pro', NOW);
    expect(s.kind === 'active' && s.accessUntil?.getTime()).toBe(NOW + DAY);
    expect(storeStateFrom(customer({ ...ANDROID, expires: NOW - DAY, grace: NOW - 3600_000 }), 'warfare_fitness_pro', NOW).kind).toBe('expired');
  });
  it('a store record still in date is not ended just because RevenueCat lists nothing', () => {
    const rec = { status: 'active', source: 'google_play', expiresAt: new Date(NOW + DAY) };
    expect(decideSync(rec, { kind: 'none' }, NOW).action).toBe('keep');
    expect(decideSync({ ...rec, expiresAt: new Date(NOW - DAY) }, { kind: 'none' }, NOW).action).toBe('revoke');
  });
});

describe('which store records the daily job checks', () => {
  const rec = (status: string, days: number, source = 'google_play') => ({ status, source, expiresAt: new Date(NOW + days * DAY) });
  it('those about to run out, just run out, or still active past their date', () => {
    expect(storeRecordNeedsCheck(rec('active', 1), NOW)).toBe(true);
    expect(storeRecordNeedsCheck(rec('active', -1), NOW)).toBe(true);
    expect(storeRecordNeedsCheck(rec('active', -40), NOW)).toBe(true);
    expect(storeRecordNeedsCheck(rec('none', -2), NOW)).toBe(true);
  });
  it('not one with weeks left, one long ended, or anything paid by card', () => {
    expect(storeRecordNeedsCheck(rec('active', 20), NOW)).toBe(false);
    expect(storeRecordNeedsCheck(rec('none', -10), NOW)).toBe(false);
    expect(storeRecordNeedsCheck(rec('active', 1, 'stripe'), NOW)).toBe(false);
    expect(storeRecordNeedsCheck(undefined, NOW)).toBe(false);
  });
});
