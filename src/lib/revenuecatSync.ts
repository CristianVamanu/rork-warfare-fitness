/**
 * Membership recovered from RevenueCat's own record of an account.
 *
 * The webhook (api/revenuecat/webhook) is how a store purchase normally
 * becomes `users/{uid}.membership`. It is also the only way, so a late or
 * lost delivery left someone who had paid looking at the paywall, and a lost
 * renewal locked out a member who was still being charged. This asks
 * RevenueCat directly what the account holds and writes the answer with the
 * same record shape the webhook writes. Server only: it uses the secret key.
 *
 * What it will not do:
 *  - grant anything RevenueCat did not confirm for this exact account;
 *  - change anything when RevenueCat cannot be reached or answers oddly;
 *  - touch a membership that is paid outside the stores (Stripe, or one an
 *    admin granted): only a record the stores own is ever ended here.
 *
 * Ordering. RevenueCat's API time and its webhook event times are both its
 * own clocks, but nothing documents that they can be compared to the second,
 * so correctness does not rest on that:
 *  - Against a webhook that lands WHILE this is asking RevenueCat: the
 *    membership record is read first and the write only goes through if the
 *    record is still exactly as it was (a compare-and-set inside a
 *    transaction). If it changed, the whole check runs again.
 *  - Against a webhook that arrives LATER carrying older news: the record's
 *    `lastEventCreated` (the guard the webhook already obeys) is moved to this
 *    server's clock minus a two-minute margin, so anything older than that is
 *    discarded and anything recent still applies as normal.
 */
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { hasActiveSubscription, subscriptionGrantsAccess } from '@/lib/membership';

/** How far behind "now" the ordering guard is set after a sync. See the note above. */
export const ORDERING_MARGIN_SECONDS = 120;
const RC_TIMEOUT_MS = 8000;
const MAX_ATTEMPTS = 3;

interface RcEntitlement { expires_date?: string | null; grace_period_expires_date?: string | null; product_identifier?: string; purchase_date?: string | null }
interface RcSubscription {
  expires_date?: string | null; grace_period_expires_date?: string | null; unsubscribe_detected_at?: string | null;
  billing_issues_detected_at?: string | null; refunded_at?: string | null; is_sandbox?: boolean; store?: string; period_type?: string;
}
export interface RcCustomerBody {
  request_date?: string;
  subscriber?: { entitlements?: Record<string, RcEntitlement>; subscriptions?: Record<string, RcSubscription> };
}

/** What RevenueCat says this account holds, reduced to what membership needs. */
export type StoreState =
  | { kind: 'active'; accessUntil: Date | undefined; cancelAtPeriodEnd: boolean; productId: string; store: 'app_store' | 'play_store'; inTrial: boolean }
  | { kind: 'expired'; productId: string }
  | { kind: 'none' };

const parse = (v: string | null | undefined): number | null => { if (!v) return null; const t = Date.parse(v); return Number.isFinite(t) ? t : null; };

/** Pure: RevenueCat's customer record → the state of our one entitlement. */
export function storeStateFrom(body: RcCustomerBody, entitlement: string, now: number): StoreState {
  const ent = body.subscriber?.entitlements?.[entitlement];
  if (!ent) return { kind: 'none' };
  const productId = ent.product_identifier ?? '';
  const sub = body.subscriber?.subscriptions?.[productId];
  const store = sub?.store === 'app_store' || sub?.store === 'mac_app_store' ? 'app_store' : 'play_store';
  const common = { cancelAtPeriodEnd: !!sub?.unsubscribe_detected_at, productId, store, inTrial: sub?.period_type === 'trial' } as const;
  // No expiry at all: an entitlement that does not lapse.
  if (ent.expires_date === null || ent.expires_date === undefined) return { kind: 'active', accessUntil: undefined, ...common };
  const expires = parse(ent.expires_date);
  if (expires === null) return { kind: 'none' };
  // While the store is retrying a failed payment it keeps the subscription
  // alive until its own grace date; that date is the real end of access.
  const grace = parse(ent.grace_period_expires_date) ?? parse(sub?.grace_period_expires_date);
  const until = grace !== null && grace > expires ? grace : expires;
  return until > now ? { kind: 'active', accessUntil: new Date(until), ...common } : { kind: 'expired', productId };
}

export interface MembershipRecord {
  status?: string; expiresAt?: unknown; source?: string; store?: string; storeProductId?: string;
  inStoreTrial?: boolean; cancelAtPeriodEnd?: boolean; lastEventCreated?: number; updatedAt?: unknown;
}

const ms = (v: unknown): number | null => {
  if (!v) return null;
  const d = (v as { toMillis?: () => number }).toMillis?.() ?? (v as { toDate?: () => Date }).toDate?.()?.getTime() ?? (v instanceof Date ? v.getTime() : typeof v === 'number' ? v : Date.parse(String(v)));
  return typeof d === 'number' && Number.isFinite(d) ? d : null;
};

export type SyncDecision =
  | { action: 'grant'; state: Extract<StoreState, { kind: 'active' }> }
  | { action: 'revoke' }
  | { action: 'keep'; reason: string };

/** Pure: what to do to the record, given what RevenueCat says. */
export function decideSync(record: MembershipRecord | undefined, state: StoreState, now: number): SyncDecision {
  const storeOwned = record?.source === 'google_play'; // the value the webhook writes for both stores
  const grants = subscriptionGrantsAccess(record);
  if (state.kind === 'active') {
    // Paid by card, or granted by an admin: that membership is not the stores' to rewrite.
    if (grants && !storeOwned) return { action: 'keep', reason: 'active membership paid outside the stores' };
    const sameExpiry = Math.abs((ms(record?.expiresAt) ?? 0) - (state.accessUntil?.getTime() ?? 0)) <= 60_000;
    const inStep = record?.status === 'active' && storeOwned && sameExpiry && !!record?.cancelAtPeriodEnd === state.cancelAtPeriodEnd
      && (record?.storeProductId ?? '') === state.productId && !!record?.inStoreTrial === state.inTrial && record?.store === state.store;
    return inStep ? { action: 'keep', reason: 'already in step' } : { action: 'grant', state };
  }
  if (!storeOwned || record?.status !== 'active') return { action: 'keep', reason: 'nothing owned by the stores to end' };
  if (state.kind === 'expired') return { action: 'revoke' };
  // RevenueCat lists no entitlement at all. End a record that has run out;
  // one that still claims time is left alone and reported, never cut short
  // on an absence.
  const expires = ms(record.expiresAt);
  return expires !== null && expires <= now ? { action: 'revoke' } : { action: 'keep', reason: 'record still in date but RevenueCat lists no entitlement' };
}

/**
 * Whether the daily job should ask RevenueCat about this store record: one
 * that is about to run out or has just done so (a renewal the webhook may
 * have missed), or one still marked active after its date (an expiry it may
 * have missed). A record with months left is not checked every night.
 */
export function storeRecordNeedsCheck(record: MembershipRecord | undefined, now: number): boolean {
  if (record?.source !== 'google_play') return false;
  const expires = ms(record.expiresAt);
  if (expires === null) return false;
  const DAY = 86_400_000;
  if (expires > now + 2 * DAY) return false;
  return record.status === 'active' || expires > now - 3 * DAY;
}

export type RcFetch =
  | { ok: true; body: RcCustomerBody }
  | { ok: false; reason: string };

/** One read of the customer from RevenueCat, with a timeout. Never throws. */
export async function fetchRevenueCatCustomer(uid: string, secret: string, fetchImpl: typeof fetch = fetch, timeoutMs = RC_TIMEOUT_MS): Promise<RcFetch> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(uid)}`, { headers: { Authorization: `Bearer ${secret}` }, signal: ctrl.signal });
    if (!res.ok) return { ok: false, reason: `RevenueCat answered HTTP ${res.status}` };
    const body = (await res.json().catch(() => null)) as RcCustomerBody | null;
    if (!body || typeof body !== 'object' || !body.subscriber || typeof body.subscriber !== 'object') return { ok: false, reason: 'RevenueCat answer was not a customer record' };
    return { ok: true, body };
  } catch (e) {
    return { ok: false, reason: (e as { name?: string })?.name === 'AbortError' ? 'RevenueCat timed out' : 'RevenueCat could not be reached' };
  } finally { clearTimeout(timer); }
}

export interface SyncResult {
  /** 'active' / 'none' are what the record says after this run; 'unconfirmed' means RevenueCat could not be asked and nothing was written. */
  status: 'active' | 'none' | 'unconfirmed';
  /** Whether the account has access right now, by the same rule every gate uses. */
  access: boolean;
  changed: boolean;
  action: 'grant' | 'revoke' | 'keep' | 'none';
  reason: string;
}

export interface SyncOptions {
  secret?: string; entitlement?: string; planId?: string; fetchImpl?: typeof fetch; now?: () => number;
  /** Decide and report, write nothing. */
  dryRun?: boolean;
}

/** The parts of the record a concurrent writer would change. Equal before and after = nobody wrote in between. */
function fingerprint(m: MembershipRecord | undefined): string {
  return JSON.stringify([m?.status ?? null, ms(m?.expiresAt), ms(m?.updatedAt), m?.lastEventCreated ?? null, m?.source ?? null]);
}

/**
 * Brings `users/{uid}.membership` into line with RevenueCat for this account.
 * `uid` must come from a verified Firebase token or from the server's own
 * records, never from a request body.
 */
export async function syncStoreMembership(db: Firestore, uid: string, opts: SyncOptions = {}): Promise<SyncResult> {
  const secret = opts.secret ?? process.env.REVENUECAT_SECRET_KEY;
  const entitlement = opts.entitlement ?? (process.env.REVENUECAT_ENTITLEMENT || 'warfare_fitness_pro');
  const planId = opts.planId ?? (process.env.REVENUECAT_PLAN_ID || undefined);
  const now = opts.now ?? Date.now;
  const userRef = db.collection('users').doc(uid);

  let last: SyncResult = { status: 'unconfirmed', access: false, changed: false, action: 'none', reason: 'not run' };
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const before = await userRef.get();
    // No account: nothing to sync, and RevenueCat is not asked (its lookup creates a customer).
    if (!before.exists) return { status: 'none', access: false, changed: false, action: 'none', reason: 'no such account' };
    const profile = before.data() ?? {};
    const record = profile.membership as MembershipRecord | undefined;
    const accessNow = hasActiveSubscription(profile);
    const standing = (reason: string): SyncResult => ({ status: 'unconfirmed', access: accessNow, changed: false, action: 'none', reason });
    if (!secret) return standing('RevenueCat secret key is not configured');

    const rc = await fetchRevenueCatCustomer(uid, secret, opts.fetchImpl);
    // Unreachable or unreadable: the record stands exactly as it is.
    if (!rc.ok) return standing(rc.reason);

    const decision = decideSync(record, storeStateFrom(rc.body, entitlement, now()), now());
    if (decision.action === 'keep') {
      return { status: subscriptionGrantsAccess(record) ? 'active' : 'none', access: accessNow, changed: false, action: 'keep', reason: decision.reason };
    }
    if (opts.dryRun) {
      return { status: decision.action === 'grant' ? 'active' : 'none', access: decision.action === 'grant' || subscriptionGrantsAccess(profile.coaching), changed: false, action: decision.action, reason: 'dry run' };
    }

    const guard = Math.floor(now() / 1000) - ORDERING_MARGIN_SECONDS;
    const seen = fingerprint(record);
    const written = await db.runTransaction(async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists) return false;
      const current = snap.data()?.membership as MembershipRecord | undefined;
      // Something else wrote this record while RevenueCat was being asked
      // (the webhook, or another sync). Its news may be newer than ours.
      if (fingerprint(current) !== seen) return false;
      const lastEventCreated = Math.max(current?.lastEventCreated ?? 0, guard);
      if (decision.action === 'revoke') {
        tx.set(userRef, { membership: { status: 'none', updatedAt: FieldValue.serverTimestamp(), lastEventCreated } }, { merge: true });
        return true;
      }
      const s = decision.state;
      tx.set(userRef, {
        // A store subscription uses up the account's trial, as the webhook records on the first purchase.
        ...(snap.data()?.trialUsedAt ? {} : { trialUsedAt: FieldValue.serverTimestamp() }),
        membership: {
          status: 'active',
          updatedAt: FieldValue.serverTimestamp(),
          // Kept when RevenueCat gives no end date, so a non-expiring entitlement is not cut off by an old date.
          expiresAt: s.accessUntil ?? FieldValue.delete(),
          cancelAtPeriodEnd: s.cancelAtPeriodEnd,
          source: 'google_play',
          store: s.store,
          storeProductId: s.productId,
          inStoreTrial: s.inTrial,
          lastEventCreated,
          // Same plan rule as the webhook: the configured plan, or none (full access).
          ...(planId ? { planId, planName: s.store === 'app_store' ? 'App Store' : 'Google Play' } : { planId: FieldValue.delete(), planName: FieldValue.delete() }),
        },
      }, { merge: true });
      return true;
    });

    if (written) {
      const granted = decision.action === 'grant';
      console.log(`[RevenueCat sync] User ${uid} membership → ${granted ? 'active' : 'none'}`);
      return { status: granted ? 'active' : 'none', access: granted || subscriptionGrantsAccess(profile.coaching), changed: true, action: decision.action, reason: granted ? 'RevenueCat shows an active subscription' : 'RevenueCat shows no active subscription' };
    }
    last = { status: 'unconfirmed', access: accessNow, changed: false, action: 'none', reason: 'membership changed while checking; try again' };
  }
  return last;
}
