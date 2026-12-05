import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * Behavioural tests for the Stripe webhook — the single most consequential
 * file in the app, and until now the least covered.
 *
 * Everything the handler touches is mocked: Stripe, the Admin SDK, and the
 * outbound mailer. What is under test is the decision logic — who gets
 * access, who loses it, what is idempotent, and what returns 500 so Stripe
 * retries. Those rules were only ever documented in comments, so a
 * regression in any of them was silent.
 */

// ── Fakes ───────────────────────────────────────────────────────────────────

interface Write { path: string; data: Record<string, unknown>; merge: boolean }

/** Minimal in-memory stand-in for the Admin Firestore surface this route uses. */
/** set(merge) merges nested maps the way Firestore does; sentinels are kept as-is. */
function deepMerge(cur: Record<string, unknown>, data: Record<string, unknown>): Record<string, unknown> {
  const out = { ...cur };
  for (const [k, v] of Object.entries(data)) {
    const plain = v && typeof v === 'object' && !(v instanceof Date) && !Array.isArray(v) && (v as object).constructor === Object;
    out[k] = plain ? deepMerge((out[k] as Record<string, unknown>) ?? {}, v as Record<string, unknown>) : v;
  }
  return out;
}

function makeDb() {
  const docs = new Map<string, Record<string, unknown>>();
  const writes: Write[] = [];
  const make = (path: string) => ({
    get: async () => ({
      exists: docs.has(path),
      data: () => docs.get(path),
    }),
    set: async (data: Record<string, unknown>, opts?: { merge?: boolean }) => {
      writes.push({ path, data, merge: !!opts?.merge });
      docs.set(path, opts?.merge ? deepMerge(docs.get(path) ?? {}, data) : { ...data });
    },
    // create(): the uniqueness primitive the partner ledger relies on.
    create: async (data: Record<string, unknown>) => {
      if (docs.has(path)) throw new Error('ALREADY_EXISTS');
      writes.push({ path, data, merge: false });
      docs.set(path, { ...data });
    },
    update: async (...args: unknown[]) => {
      if (!docs.has(path)) { const e = new Error('NOT_FOUND'); (e as { code?: number }).code = 5; throw e; }
      // Varargs form: update(FieldPath, value, FieldPath, value, ...)
      if (args.length > 1) {
        const cur = { ...docs.get(path) };
        for (let i = 0; i < args.length; i += 2) {
          delete cur[(args[i] as { path: string }).path];
        }
        docs.set(path, cur);
        return;
      }
      const data = args[0] as Record<string, unknown>;
      writes.push({ path, data, merge: true });
      docs.set(path, { ...docs.get(path), ...data });
    },
  });
  // Equality-only query support, enough for the partner ledger lookups.
  const query = (c: string, filters: { f: string; v: unknown }[]) => ({
    where: (f: string, _op: string, v: unknown) => query(c, [...filters, { f, v }]),
    limit: () => query(c, filters),
    get: async () => {
      const rows = [...docs.entries()].filter(([p]) => p.startsWith(`${c}/`))
        .filter(([, d]) => filters.every(({ f, v }) => f.split('.').reduce<unknown>((a, k) => (a && typeof a === 'object' ? (a as Record<string, unknown>)[k] : undefined), d) === v));
      return { empty: rows.length === 0, size: rows.length, docs: rows.map(([p, d]) => ({ id: p.split('/').pop()!, data: () => d, ref: make(p) })) };
    },
  });
  return {
    docs, writes,
    collection: (c: string) => ({ doc: (d: string) => make(`${c}/${d}`), where: (f: string, op: string, v: unknown) => query(c, [{ f, v }]), add: async (d: Record<string, unknown>) => make(`${c}/${Math.random()}`).set(d) }),
    // The ordering guard in setSubscriptionStatus reads-then-writes inside a
    // transaction. Serial here; the real one is atomic.
    runTransaction: async <T,>(fn: (tx: unknown) => Promise<T>): Promise<T> => fn({
      get: (ref: { get: () => Promise<unknown> }) => ref.get(),
      set: (ref: { set: (d: Record<string, unknown>, o?: { merge?: boolean }) => Promise<void> }, d: Record<string, unknown>, o?: { merge?: boolean }) => { void ref.set(d, o); },
      update: (ref: { update: (d: Record<string, unknown>) => Promise<void> }, d: Record<string, unknown>) => { void ref.update(d); },
    }),
    /**
     * The named subscription map as it actually exists on the stored doc.
     * Deliberately reads the resolved document rather than the write log:
     * a dotted-key write lands as a top-level field NAMED "membership.status"
     * and leaves this undefined, which is exactly the bug this must catch.
     */
    sub: (path: string, field: 'membership' | 'coaching') =>
      (docs.get(path)?.[field] ?? {}) as Record<string, unknown>,
    /** Every field written to any doc under this path, flattened. */
    written: (path: string) => Object.assign({}, ...writes.filter((w) => w.path === path).map((w) => w.data)),
    wroteTo: (path: string) => writes.some((w) => w.path === path),
  };
}

let db = makeDb();
let stripe: Record<string, unknown>;
let constructEventImpl: (body: string, sig: string, secret: string) => unknown;
const sentEmails: { to: string; subject: string }[] = [];
const reminderArgs: Record<string, unknown>[] = [];

vi.mock('@/lib/firebase-admin', () => ({
  getAdminApp: () => ({}),
  getAdminDb: () => db,
}));
vi.mock('@/lib/stripe', () => ({
  getStripe: async () => stripe,
  getStripeWebhookSecret: async () => 'whsec_test',
}));
vi.mock('@/lib/email', () => ({
  sendEmail: async (m: { to: string; subject: string }) => { sentEmails.push(m); },
  paymentFailedEmailHtml: () => '<p/>',
  trialChargeReminderEmailHtml: (o: Record<string, unknown>) => { reminderArgs.push(o); return '<p/>'; },
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: () => '__ts__',
    delete: () => '__delete__',
    arrayUnion: (...v: unknown[]) => ({ __arrayUnion: v }),
    arrayRemove: (...v: unknown[]) => ({ __arrayRemove: v }),
    increment: (n: number) => ({ __increment: n }),
  },
  // Single-segment path — the way a field name containing a dot is addressed.
  FieldPath: class { constructor(public path: string) {} },
}));

// Imported after the mocks are registered.
const { POST } = await import('./route');

function rawReq() {
  return new Request('https://x/api/stripe/webhook', {
    method: 'POST',
    headers: { 'stripe-signature': 'sig' },
    body: '{}',
  }) as unknown as Parameters<typeof POST>[0];
}

function req(event: unknown) {
  constructEventImpl = () => event;
  return rawReq();
}

const USER = 'users/u1';

beforeEach(() => {
  db = makeDb();
  db.docs.set(USER, { email: 'a@b.c', displayName: 'Ann' });
  sentEmails.length = 0;
  reminderArgs.length = 0;
  stripe = {
    webhooks: { constructEvent: (b: string, s: string, k: string) => constructEventImpl(b, s, k) },
    subscriptions: {
      retrieve: async () => ({ id: 'sub_1', status: 'active', current_period_end: 1893456000, metadata: { userId: 'u1' } }),
      cancel: async () => ({ status: 'canceled' }),
      list: async () => ({ data: [] }),
    },
    charges: { retrieve: async () => ({ id: 'ch_1', refunded: true, payment_intent: null, metadata: {}, customer: null }) },
    paymentIntents: { retrieve: async () => ({ metadata: {} }) },
    invoices: { list: async () => ({ data: [] }) },
  };
});

// ── Signature ───────────────────────────────────────────────────────────────

describe('signature verification', () => {
  it('rejects an unverifiable payload with 400 and touches nothing', async () => {
    constructEventImpl = () => { throw new Error('bad sig'); };
    // rawReq, not req() — req() installs its own constructEvent stub and
    // would overwrite the throwing one this test is about.
    const res = await POST(rawReq());
    expect(res.status).toBe(400);
    expect(db.writes).toHaveLength(0);
  });
});

// ── Granting access ─────────────────────────────────────────────────────────

describe('checkout.session.completed', () => {
  const session = (over: Record<string, unknown> = {}) => ({
    id: 'evt_1', type: 'checkout.session.completed',
    data: { object: { mode: 'subscription', payment_status: 'paid', subscription: 'sub_1', metadata: { userId: 'u1', kind: 'membership', planId: 'p1', planName: 'Pro' }, ...over } },
  });

  it('grants membership when the payment is paid', async () => {
    const res = await POST(req(session()));
    expect(res.status).toBe(200);
    expect(db.sub(USER, 'membership').status).toBe('active');
    expect(db.sub(USER, 'membership').planId).toBe('p1');
  });

  it('does NOT grant when payment is unpaid and the subscription is incomplete', async () => {
    (stripe.subscriptions as { retrieve: unknown }).retrieve = async () => ({ id: 'sub_1', status: 'incomplete', metadata: { userId: 'u1' } });
    await POST(req(session({ payment_status: 'unpaid' })));
    expect(db.wroteTo(USER)).toBe(false);
  });

  it('grants a no-payment-required free trial once Stripe says trialing', async () => {
    (stripe.subscriptions as { retrieve: unknown }).retrieve = async () => ({ id: 'sub_1', status: 'trialing', current_period_end: 1893456000, metadata: { userId: 'u1' } });
    await POST(req(session({ payment_status: 'no_payment_required' })));
    expect(db.sub(USER, 'membership').status).toBe('active');
  });

  it('writes trialUsedAt in the SAME write as the grant when a trial was used', async () => {
    await POST(req(session({ metadata: { userId: 'u1', kind: 'membership', trialUsed: 'true' } })));
    // One atomic write, not a second fire-and-forget one — a separate write
    // could fail silently and leave trial farming wide open.
    const grant = db.writes.find(
      (w) => w.path === USER && (w.data.membership as { status?: string } | undefined)?.status === 'active',
    );
    expect(grant).toBeDefined();
    expect(grant!.data.trialUsedAt).toBe('__ts__');
  });

  it('does not mark trialUsedAt when no trial was involved', async () => {
    await POST(req(session()));
    expect(db.written(USER).trialUsedAt).toBeUndefined();
  });

  it('records a one-time program purchase', async () => {
    await POST(req({
      id: 'evt_p', type: 'checkout.session.completed',
      data: { object: { mode: 'payment', payment_status: 'paid', metadata: { userId: 'u1', kind: 'program_purchase', programId: 'prog9' } } },
    }));
    expect(db.written(USER).purchasedProgramIds).toEqual({ __arrayUnion: ['prog9'] });
  });

  it('survives a deleted user doc instead of throwing NOT_FOUND', async () => {
    db.docs.delete(USER); // account deleted while the subscription was live
    const res = await POST(req(session()));
    expect(res.status).toBe(200);
  });
});

// ── Subscription lifecycle ──────────────────────────────────────────────────

describe('customer.subscription.updated', () => {
  const evt = (status: string, over: Record<string, unknown> = {}) => ({
    id: `evt_${status}`, type: 'customer.subscription.updated',
    data: { object: { id: 'sub_1', status, current_period_end: 1893456000, metadata: { userId: 'u1', kind: 'membership' }, ...over } },
  });

  it.each(['active', 'trialing', 'past_due'])('keeps access for status "%s"', async (status) => {
    await POST(req(evt(status)));
    expect(db.sub(USER, 'membership').status).toBe('active');
  });

  it.each(['canceled', 'unpaid', 'incomplete_expired'])('revokes access for status "%s"', async (status) => {
    await POST(req(evt(status)));
    expect(db.sub(USER, 'membership').status).toBe('none');
  });

  it('a dead card subscription does not end a membership the stores are paying for', async () => {
    db.docs.set(USER, { email: 'a@b.c', membership: { status: 'active', source: 'google_play', stripeSubscriptionId: 'sub_1', expiresAt: new Date(Date.now() + 86_400_000) } });
    await POST(req(evt('unpaid')));
    expect(db.sub(USER, 'membership').status).toBe('active');
    expect(db.sub(USER, 'membership').source).toBe('google_play');
  });

  it('a dead OLD subscription does not end a membership held by a different, live one', async () => {
    db.docs.set(USER, { email: 'a@b.c', membership: { status: 'active', source: 'stripe', stripeSubscriptionId: 'sub_new', expiresAt: new Date(Date.now() + 86_400_000) } });
    await POST(req(evt('incomplete_expired')));
    expect(db.sub(USER, 'membership').status).toBe('active');
    expect(db.sub(USER, 'membership').stripeSubscriptionId).toBe('sub_new');
  });

  it('still ends the membership when the dead subscription is the one on record', async () => {
    db.docs.set(USER, { email: 'a@b.c', membership: { status: 'active', source: 'stripe', stripeSubscriptionId: 'sub_1', expiresAt: new Date(Date.now() + 86_400_000) } });
    await POST(req(evt('unpaid')));
    expect(db.sub(USER, 'membership').status).toBe('none');
  });

  it('still ends a store-labelled record that has already run out', async () => {
    db.docs.set(USER, { email: 'a@b.c', membership: { status: 'active', source: 'google_play', expiresAt: new Date(Date.now() - 10 * 86_400_000) } });
    await POST(req(evt('canceled')));
    expect(db.sub(USER, 'membership').status).toBe('none');
  });

  it('records the period end so a stale active can expire on its own', async () => {
    await POST(req(evt('active')));
    expect(db.sub(USER, 'membership').expiresAt).toBeInstanceOf(Date);
  });

  it('carries cancel_at_period_end through', async () => {
    await POST(req(evt('active', { cancel_at_period_end: true })));
    expect(db.sub(USER, 'membership').cancelAtPeriodEnd).toBe(true);
  });

  it('an upgrade rewrites the plan id — the tier a paying member is on comes from here', async () => {
    // The real-money path. change-plan puts the NEW plan id on the Stripe
    // subscription's metadata; this event carries it back. Both the app
    // (resolvePlanLock) and the security rules (planCoversLibrary) key
    // off membership.planId, so if this did not update, a member who paid
    // for the full tier would stay locked on the entry tier.
    db.docs.set(USER, { email: 'a@b.c', membership: { status: 'active', planId: 'conquer', planName: 'Conquer', stripeSubscriptionId: 'sub_1' } });
    await POST(req(evt('active', { metadata: { userId: 'u1', kind: 'membership', planId: 'vanguard', planName: 'Vanguard' } })));
    const m = db.sub(USER, 'membership');
    expect(m.planId).toBe('vanguard');
    expect(m.planName).toBe('Vanguard');
    expect(m.status).toBe('active');
    expect(m.stripeSubscriptionId).toBe('sub_1');
  });

  it('routes coaching to its own field, never membership', async () => {
    await POST(req({
      id: 'evt_c', type: 'customer.subscription.updated',
      data: { object: { id: 'sub_2', status: 'active', metadata: { userId: 'u1', kind: 'coaching' } } },
    }));
    expect(db.sub(USER, 'coaching').status).toBe('active');
    expect(db.sub(USER, 'membership').status).toBeUndefined();
  });
});

describe('customer.subscription.deleted', () => {
  it('revokes access', async () => {
    await POST(req({
      id: 'evt_d', type: 'customer.subscription.deleted',
      data: { object: { id: 'sub_1', metadata: { userId: 'u1', kind: 'membership' } } },
    }));
    expect(db.sub(USER, 'membership').status).toBe('none');
  });
});

// ── Delivery order ──────────────────────────────────────────────────────────
// Stripe does not guarantee order, and the event ledger only dedupes replays
// of the SAME id. A delayed retry of an older "active" must not undo a newer
// "deleted" — that was the one gap that re-granted access after a cancel.
describe('out-of-order delivery', () => {
  const updated = (id: string, created: number, status: string) => ({
    id, created, type: 'customer.subscription.updated',
    data: { object: { id: 'sub_1', status, current_period_end: 1893456000, metadata: { userId: 'u1', kind: 'membership' } } },
  });
  const deleted = (id: string, created: number) => ({
    id, created, type: 'customer.subscription.deleted',
    data: { object: { id: 'sub_1', metadata: { userId: 'u1', kind: 'membership' } } },
  });

  it('discards an older "active" that arrives after a newer "deleted"', async () => {
    await POST(req(deleted('evt_del', 2_000)));
    expect(db.sub(USER, 'membership').status).toBe('none');
    const res = await POST(req(updated('evt_old_active', 1_000, 'active')));
    expect(res.status).toBe(200);                       // acked so Stripe stops retrying
    expect(db.sub(USER, 'membership').status).toBe('none');
  });

  it('still applies a genuinely newer event', async () => {
    await POST(req(deleted('evt_del', 1_000)));
    await POST(req(updated('evt_new_active', 2_000, 'active')));
    expect(db.sub(USER, 'membership').status).toBe('active');
    expect(db.sub(USER, 'membership').lastEventCreated).toBe(2_000);
  });

  it('applies events that carry no created timestamp (legacy fixtures) unconditionally', async () => {
    await POST(req(deleted('evt_del', 2_000)));
    await POST(req({ id: 'evt_nots', type: 'customer.subscription.updated',
      data: { object: { id: 'sub_1', status: 'active', metadata: { userId: 'u1', kind: 'membership' } } } }));
    expect(db.sub(USER, 'membership').status).toBe('active');
  });
});

// ── Refunds and disputes ────────────────────────────────────────────────────

describe('charge.refunded', () => {
  const evt = { id: 'evt_r', type: 'charge.refunded', data: { object: { id: 'ch_1' } } };

  it('leaves a PARTIAL refund alone — a goodwill credit must not kill a paying member', async () => {
    (stripe.charges as { retrieve: unknown }).retrieve = async () => ({ id: 'ch_1', refunded: false, payment_intent: null, metadata: {}, customer: null });
    await POST(req(evt));
    expect(db.wroteTo(USER)).toBe(false);
  });

  it('revokes on a FULL refund and cancels the subscription at Stripe', async () => {
    const cancel = vi.fn(async () => ({ status: 'canceled' }));
    (stripe.subscriptions as { cancel: unknown }).cancel = cancel;
    (stripe.charges as { retrieve: unknown }).retrieve = async () => ({
      id: 'ch_1', refunded: true, payment_intent: null, metadata: {},
      customer: 'cus_1', invoice: { subscription: 'sub_1' },
    });
    await POST(req(evt));
    expect(db.sub(USER, 'membership').status).toBe('none');
    expect(cancel).toHaveBeenCalledWith('sub_1');
  });

  it('revokes a refunded one-time program purchase', async () => {
    (stripe.charges as { retrieve: unknown }).retrieve = async () => ({
      id: 'ch_1', refunded: true, payment_intent: 'pi_1', metadata: {}, customer: null,
    });
    (stripe.paymentIntents as { retrieve: unknown }).retrieve = async () => ({
      metadata: { kind: 'program_purchase', userId: 'u1', programId: 'prog9' },
    });
    await POST(req(evt));
    expect(db.written(USER).purchasedProgramIds).toEqual({ __arrayRemove: ['prog9'] });
  });

  it('refuses to guess when a customer has several live subscriptions and none match', async () => {
    (stripe.charges as { retrieve: unknown }).retrieve = async () => ({ id: 'ch_1', refunded: true, payment_intent: null, metadata: {}, customer: 'cus_1' });
    (stripe.subscriptions as { list: unknown }).list = async () => ({
      data: [{ id: 'sub_a', status: 'active' }, { id: 'sub_b', status: 'active' }],
    });
    await POST(req(evt));
    // Cancelling the wrong one is worse than leaving it for manual review.
    expect(db.wroteTo(USER)).toBe(false);
  });

  it('treats a dispute as full severity even when the charge is not fully refunded', async () => {
    (stripe.charges as { retrieve: unknown }).retrieve = async () => ({
      id: 'ch_1', refunded: false, payment_intent: null, metadata: {},
      customer: 'cus_1', invoice: { subscription: 'sub_1' },
    });
    await POST(req({ id: 'evt_disp', type: 'charge.dispute.created', data: { object: { charge: 'ch_1' } } }));
    expect(db.sub(USER, 'membership').status).toBe('none');
  });
});

// ── Failed payment ──────────────────────────────────────────────────────────

describe('invoice.payment_failed', () => {
  const evt = { id: 'evt_f', type: 'invoice.payment_failed', data: { object: { subscription: 'sub_1' } } };

  it('emails the customer but does NOT revoke — Stripe is still retrying', async () => {
    (stripe.subscriptions as { retrieve: unknown }).retrieve = async () => ({ id: 'sub_1', status: 'past_due', metadata: { userId: 'u1' } });
    await POST(req(evt));
    expect(sentEmails).toHaveLength(1);
    expect(db.wroteTo(USER)).toBe(false);
  });

  it('warns once per invoice, not once per retry attempt', async () => {
    (stripe.subscriptions as { retrieve: unknown }).retrieve = async () => ({ id: 'sub_1', status: 'past_due', metadata: { userId: 'u1' } });
    const attempt = (n: number) => ({ id: `evt_f_${n}`, type: 'invoice.payment_failed', data: { object: { id: 'in_1', subscription: 'sub_1' } } });
    await POST(req(attempt(1)));
    await POST(req(attempt(2)));   // distinct event id — the ledger does not catch this
    await POST(req(attempt(3)));
    expect(sentEmails).toHaveLength(1);
  });
});

describe('customer.subscription.trial_will_end — a paid trial names its amount and date', () => {
  // A $1-for-7-days trial converting to £49/month. Stripe fires this three
  // days before trial_end with the subscription object.
  const inThreeDays = Math.floor(Date.now() / 1000) + 3 * 86_400;
  const sub = {
    id: 'sub_1', status: 'trialing', trial_end: inThreeDays,
    metadata: { userId: 'u1', planName: 'Vanguard' },
    items: { data: [{ price: { unit_amount: 4900, currency: 'gbp', recurring: { interval: 'month', interval_count: 1 } } }] },
  };
  const evt = { id: 'evt_t', type: 'customer.subscription.trial_will_end', data: { object: sub } };

  it('emails the exact amount, cadence, plan and date — the facts a dispute form asks for', async () => {
    await POST(req(evt));
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].to).toBe('a@b.c');
    expect(sentEmails[0].subject).toContain('£49 a month');
    expect(sentEmails[0].subject).toContain('Vanguard');
    expect(reminderArgs[0]).toMatchObject({ planName: 'Vanguard', amountLabel: '£49', cadence: 'a month', name: 'Ann' });
    expect(reminderArgs[0].chargeDate).toMatch(/\d{1,2} \w+ \d{4}/);
  });

  it('says what the charge will look like on a statement, from config when set', async () => {
    db.docs.set('system/config', { appName: 'Warfare Fitness', statementDescriptor: 'WARFAREFITNESS.COM' });
    await POST(req(evt));
    expect(reminderArgs[0].statementDescriptor).toBe('WARFAREFITNESS.COM');
  });

  it('does not send twice on a replayed delivery', async () => {
    await POST(req(evt));
    await POST(req(evt));
    expect(sentEmails).toHaveLength(1);
  });
});

// ── Idempotency and retries ─────────────────────────────────────────────────

describe('delivery guarantees', () => {
  const evt = {
    id: 'evt_dup', type: 'customer.subscription.updated',
    data: { object: { id: 'sub_1', status: 'active', metadata: { userId: 'u1', kind: 'membership' } } },
  };

  it('processes an event once and skips the replay', async () => {
    await POST(req(evt));
    const after = db.writes.length;
    const res = await POST(req(evt));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ duplicate: true });
    expect(db.writes.length).toBe(after);
  });

  it('does not send a second payment-failed email on a replay', async () => {
    const failed = { id: 'evt_f2', type: 'invoice.payment_failed', data: { object: { subscription: 'sub_1' } } };
    (stripe.subscriptions as { retrieve: unknown }).retrieve = async () => ({ id: 'sub_1', status: 'past_due', metadata: { userId: 'u1' } });
    await POST(req(failed));
    await POST(req(failed));
    expect(sentEmails).toHaveLength(1);
  });

  it('returns 500 so Stripe retries, and does NOT mark the event processed', async () => {
    (stripe.subscriptions as { retrieve: unknown }).retrieve = async () => { throw new Error('Firestore blip'); };
    const boom = { id: 'evt_boom', type: 'invoice.payment_failed', data: { object: { subscription: 'sub_1' } } };
    const res = await POST(req(boom));
    expect(res.status).toBe(500);
    expect(db.wroteTo('stripeEvents/evt_boom')).toBe(false);
  });

  it('ignores unknown event types without error', async () => {
    const res = await POST(req({ id: 'evt_x', type: 'invoice.upcoming', data: { object: {} } }));
    expect(res.status).toBe(200);
    expect(db.wroteTo(USER)).toBe(false);
  });
});

// ── Renewal and recovery ────────────────────────────────────────────────────

describe('invoice.paid', () => {
  const paid = (over: Record<string, unknown> = {}) => ({
    id: 'evt_paid', type: 'invoice.paid',
    data: { object: { subscription: 'sub_1', ...over } },
  });

  it('refreshes the stored period end when a renewal is paid', async () => {
    const res = await POST(req(paid()));
    expect(res.status).toBe(200);
    expect(db.sub(USER, 'membership').status).toBe('active');
    expect(db.sub(USER, 'membership').expiresAt).toBeInstanceOf(Date);
  });

  it('restores a recovered past_due member rather than leaving them stale', async () => {
    // The case this handler exists for: card failed, member updated it,
    // Stripe retried and succeeded. past_due is deliberately still-active,
    // so what matters is that expiresAt moves forward again.
    stripe.subscriptions = {
      retrieve: async () => ({ id: 'sub_1', status: 'past_due', current_period_end: 1893456000, metadata: { userId: 'u1' } }),
    };
    const res = await POST(req(paid()));
    expect(res.status).toBe(200);
    expect(db.sub(USER, 'membership').status).toBe('active');
  });

  it('ignores a one-off invoice with no subscription', async () => {
    // Program purchases arrive as invoices too and are handled by
    // checkout.session.completed — this must not touch them.
    const res = await POST(req(paid({ subscription: null })));
    expect(res.status).toBe(200);
    expect(db.wroteTo(USER)).toBe(false);
  });

  it('writes nothing when the subscription carries no userId', async () => {
    stripe.subscriptions = {
      retrieve: async () => ({ id: 'sub_1', status: 'active', current_period_end: 1893456000, metadata: {} }),
    };
    const res = await POST(req(paid()));
    expect(res.status).toBe(200);
    expect(db.wroteTo(USER)).toBe(false);
  });
});

// ── Trial conversion warning ────────────────────────────────────────────────

describe('customer.subscription.trial_will_end', () => {
  const willEnd = (over: Record<string, unknown> = {}) => ({
    id: 'evt_twe', type: 'customer.subscription.trial_will_end',
    data: { object: { id: 'sub_1', trial_end: Math.floor(Date.now() / 1000) + 3 * 86400, metadata: { userId: 'u1' }, ...over } },
  });

  it('warns the member before the first real charge', async () => {
    // Under a Stripe-run trial the app's own createdAt-anchored warning is
    // suppressed, so this is the ONLY notice before money moves.
    const res = await POST(req(willEnd()));
    expect(res.status).toBe(200);
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].to).toBe('a@b.c');
    // Date, not a countdown: the date is what they will search their inbox
    // for on the day the charge appears.
    expect(sentEmails[0].subject).toMatch(/trial ends \d{1,2} \w+ \d{4}/);
  });

  it('never grants or revokes access', async () => {
    await POST(req(willEnd()));
    expect(db.wroteTo(USER)).toBe(false);
  });

  it('stays quiet when the subscription carries no userId', async () => {
    const res = await POST(req(willEnd({ metadata: {} })));
    expect(res.status).toBe(200);
    expect(sentEmails).toHaveLength(0);
  });
});

// ── The shape of the write itself ───────────────────────────────────────────

describe('subscription record shape', () => {
  const session = () => ({
    id: 'evt_shape', type: 'checkout.session.completed',
    data: { object: { mode: 'subscription', payment_status: 'paid', subscription: 'sub_1', metadata: { userId: 'u1', kind: 'membership', planId: 'p1', planName: 'Pro' } } },
  });

  it('writes a real nested map, not a field named "membership.status"', async () => {
    // The bug this guards: set() does NOT read dotted keys as field paths the
    // way update() does — it creates a top-level field whose NAME contains a
    // dot. That left `membership.status: "active"` beside an absent
    // `membership`, so hasActiveSubscription() saw no subscription and a
    // paying member was locked out of what they had just been charged for.
    await POST(req(session()));
    const doc = db.docs.get(USER)!;
    expect(typeof doc.membership).toBe('object');
    expect((doc.membership as { status: string }).status).toBe('active');
    expect(Object.keys(doc)).not.toContain('membership.status');
  });

  it('keeps the subscription id and plan inside that same map', async () => {
    // These are what the billing portal and the paywall read. Under the old
    // shape they were all stranded at the top level too, which is why a
    // member had no way to manage the billing they had started.
    await POST(req(session()));
    const m = db.sub(USER, 'membership');
    expect(m.stripeSubscriptionId).toBe('sub_1');
    expect(m.planId).toBe('p1');
    expect(m.expiresAt).toBeInstanceOf(Date);
  });
});


// ── Partner program ─────────────────────────────────────────────────────────

describe('partner attribution and commission', () => {
  const PARTNER = 'partners/p1';
  beforeEach(() => {
    db.docs.set(PARTNER, { uid: 'p1', code: 'MIKE', status: 'active', profile: { name: 'Mike', email: 'mike@x.com' } });
    db.docs.set('partnerCodes/MIKE', { partnerId: 'p1' });
    db.docs.set('config/partnerProgram', { defaultPercent: 30, holdDays: 30 });
    stripe.subscriptions = {
      retrieve: async () => ({ id: 'sub_1', status: 'active', current_period_end: 1893456000, metadata: { userId: 'u1', kind: 'membership', partnerId: 'p1', partnerCode: 'MIKE', planName: 'Pro' } }),
    };
    (stripe.charges as { retrieve: unknown }).retrieve = async () => ({ id: 'ch_1', balance_transaction: { fee: 117 }, payment_method_details: { card: { fingerprint: 'fp_a' } } });
  });

  it('locks the member to the partner when checkout completes', async () => {
    await POST(req({
      id: 'evt_pc', type: 'checkout.session.completed',
      data: { object: { mode: 'subscription', payment_status: 'paid', subscription: 'sub_1', metadata: { userId: 'u1', kind: 'membership', partnerId: 'p1', partnerCode: 'MIKE' } } },
    }));
    const a = db.docs.get(USER)?.attribution as { partnerId?: string; lockedAt?: unknown };
    expect(a.partnerId).toBe('p1');
    expect(a.lockedAt).toBeInstanceOf(Date);
    expect(db.sub(USER, 'membership').status).toBe('active');
  });

  it('writes one commission row per paid invoice, net of the Stripe fee', async () => {
    const paid = (id: string, evt: string) => ({ id: evt, type: 'invoice.paid', data: { object: { id, subscription: 'sub_1', amount_paid: 2999, currency: 'usd', charge: 'ch_1' } } });
    expect((await POST(req(paid('in_1', 'evt_i1')))).status).toBe(200);
    const row = db.docs.get('partnerLedger/in_1') as { commissionCents: number; netCents: number; status: string; percent: number };
    expect(row).toMatchObject({ percent: 30, netCents: 2882, commissionCents: 865, status: 'pending' });
    // a redelivery of the same invoice under a new event id is still one row
    await POST(req(paid('in_1', 'evt_i1_again')));
    expect([...db.docs.keys()].filter((k) => k.startsWith('partnerLedger/')).length).toBe(1);
    // a $0 trial invoice earns nothing
    await POST(req({ id: 'evt_i0', type: 'invoice.paid', data: { object: { id: 'in_0', subscription: 'sub_1', amount_paid: 0, currency: 'usd' } } }));
    expect(db.docs.has('partnerLedger/in_0')).toBe(false);
  });

  it('never pays a partner who is no longer active', async () => {
    db.docs.set(PARTNER, { ...db.docs.get(PARTNER), status: 'suspended' });
    await POST(req({ id: 'evt_i2', type: 'invoice.paid', data: { object: { id: 'in_2', subscription: 'sub_1', amount_paid: 2999, currency: 'usd', charge: 'ch_1' } } }));
    expect(db.docs.has('partnerLedger/in_2')).toBe(false);
  });

  it('claws the commission back on a refund', async () => {
    await POST(req({ id: 'evt_i3', type: 'invoice.paid', data: { object: { id: 'in_3', subscription: 'sub_1', amount_paid: 2999, currency: 'usd', charge: 'ch_1' } } }));
    (stripe.charges as { retrieve: unknown }).retrieve = async () => ({
      id: 'ch_1', refunded: true, amount_refunded: 2999, payment_intent: null, metadata: {}, customer: 'cus_1', invoice: { id: 'in_3', subscription: 'sub_1' },
    });
    (stripe.subscriptions as { cancel: unknown }).cancel = async () => ({ status: 'canceled' });
    await POST(req({ id: 'evt_rf', type: 'charge.refunded', data: { object: { id: 'ch_1' } } }));
    const cb = db.docs.get('partnerLedger/in_3_rf_evt_rf') as { status: string; commissionCents: number };
    expect(cb).toMatchObject({ status: 'clawback', commissionCents: -865 });
    expect((db.docs.get('partnerLedger/in_3') as { status: string }).status).toBe('rejected');
  });

  it('a commission failure never blocks the member\'s renewal', async () => {
    (stripe.charges as { retrieve: unknown }).retrieve = async () => { throw new Error('stripe down'); };
    const res = await POST(req({ id: 'evt_i4', type: 'invoice.paid', data: { object: { id: 'in_4', subscription: 'sub_1', amount_paid: 2999, currency: 'usd', charge: 'ch_1' } } }));
    expect(res.status).toBe(200);
    expect(db.sub(USER, 'membership').status).toBe('active');
    // computed on gross when the fee lookup fails
    expect((db.docs.get('partnerLedger/in_4') as { commissionCents: number }).commissionCents).toBe(900);
  });
});
