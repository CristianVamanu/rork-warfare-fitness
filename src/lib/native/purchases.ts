/**
 * Google Play and App Store subscriptions in the apps, through RevenueCat.
 *
 * On inside the app; the public "goog_..." SDK key is below (overridable
 * with NEXT_PUBLIC_REVENUECAT_ANDROID_KEY). The member is logged in to
 * RevenueCat with their Firebase uid, so the RevenueCat webhook
 * (/api/revenuecat/webhook) can write the membership to the right account.
 * App builds without the plugin reject the import; callers then fall back
 * to the plain membership notice.
 */
import { nativePlatform } from '@/lib/native/health';
import { syncMembershipFromServer } from '@/lib/native/storeSync';
import { reportIssue } from '@/lib/reportIssue';

// RevenueCat's public Google Play SDK key. Public by design (it ships inside
// every app build); an env value overrides it.
const KEY = process.env.NEXT_PUBLIC_REVENUECAT_ANDROID_KEY || 'goog_hybWGqQAoooKClEMBLOffJKUyld';

// RevenueCat's public App Store SDK key. Public by design, like the Google
// Play one; an env value overrides it.
const IOS_KEY = process.env.NEXT_PUBLIC_REVENUECAT_IOS_KEY || 'appl_VlaAVOismZuSNWQEQkjZpdVolAK';

const keyForPlatform = () => (nativePlatform() === 'ios' ? IOS_KEY : nativePlatform() === 'android' ? KEY : '');

export function inAppPurchasesEnabled(): boolean {
  return !!keyForPlatform();
}

/** The store this app build sells through, for wording. */
export function storeName(): 'the App Store' | 'Google Play' {
  return nativePlatform() === 'ios' ? 'the App Store' : 'Google Play';
}

let configuredFor: string | null = null;
let step = 'start';

// RevenueCat's own native log lines, kept so the paywall's error box can show
// the real reason a load failed (a screenshot is then the whole diagnosis).
const rcLog: string[] = [];
export function revenueCatLog(): string[] { return rcLog.slice(-12); }

// A native call that never answers would leave the paywall spinning forever;
// fail with a step code instead so the screen can say what got stuck.
function within<T>(p: Promise<T>, ms: number, step: string): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej({ code: `timeout-${step}` }), ms))]);
}

/** uid '' = not signed in yet (onboarding, before the account exists): RevenueCat
 *  runs anonymously, and the first call with the real uid logs in, which moves
 *  the anonymous customer onto that account before anything is bought. */
async function rc(uid: string) {
  step = 'plugin';
  const { Purchases, LOG_LEVEL } = await within(import('@revenuecat/purchases-capacitor'), 10000, 'plugin');
  if (configuredFor === null) {
    try {
      await Purchases.setLogLevel({ level: LOG_LEVEL.DEBUG });
      // The native side passes one object ({ logLevel, message }), not two args.
      await Purchases.setLogHandler(((a: unknown, b?: unknown) => {
        const o = (a && typeof a === 'object' ? a : { logLevel: a, message: b }) as { logLevel?: unknown; message?: unknown };
        rcLog.push(`${String(o.logLevel ?? '')}: ${String(o.message ?? JSON.stringify(a)).slice(0, 220)}`);
        if (rcLog.length > 40) rcLog.shift();
      }) as never);
    } catch { /* logging is best effort */ }
    step = 'configure';
    await within(Purchases.configure({ apiKey: keyForPlatform(), ...(uid ? { appUserID: uid } : {}) }), 10000, 'configure');
    configuredFor = uid;
  } else if (uid && configuredFor !== uid) {
    step = 'login';
    await within(Purchases.logIn({ appUserID: uid }), 10000, 'login');
    configuredFor = uid;
  }
  // NEVER return the plugin itself from an async function: Capacitor's plugin
  // object answers every property with a function, including `then`, so the
  // promise machinery treats it as a promise, calls the (non-existent) native
  // method "then", and this function's promise never settles. That was the
  // endless spinner. Wrapped in a plain object it is returned as-is.
  return { P: Purchases };
}

export interface StorePackage { id: string; title: string; price: string; /** The same price as a number, in `currency`. */ amount: number | null; currency: string | null; period: string | null; /** e.g. "7-day" when Google Play offers a free trial on this plan */ trial: string | null; /** What the store returned for this plan (Google Play: every offer this account may have), for the paywall's details line. */ offers: string[]; raw: unknown }

/** The current offering's packages, priced by the store in the member's currency.
 *  Pass '' before the account exists (onboarding). */
export function loadPackages(uid: string): Promise<StorePackage[]> {
  // One overall budget as well as the per-step ones: the member should see
  // a reason within seconds, not after every step has timed out in turn.
  return within(loadPackagesInner(uid), 12000, 'total').catch((e: unknown) => {
    const c = (e as { code?: string })?.code;
    throw c === 'timeout-total' ? { code: `timeout-total@${step}` } : e;
  });
}

// The store's plans for the offer screen, asked for while the quiz is still
// being answered so the offer opens with prices already there. One request,
// shared by every caller; a failure is forgotten so the next ask tries again.
let early: Promise<StorePackage[]> | null = null;
/** Starts loading the store's plans now (no account needed). Safe to call repeatedly. */
export function preloadPackages(): void { void preloadedPackages(); }
/** The plans asked for by preloadPackages, or asked for now if nobody has yet. Never rejects: no plans is []. */
export function preloadedPackages(): Promise<StorePackage[]> {
  if (!early) early = loadPackages('').catch(() => { early = null; return [] as StorePackage[]; });
  return early;
}

async function loadPackagesInner(uid: string): Promise<StorePackage[]> {
  const { P } = await rc(uid);
  step = 'offerings';
  const o = await within(P.getOfferings(), 15000, 'offerings');
  const available = o.current?.availablePackages ?? [];
  // App Store: a free trial is once per Apple Account. A trial is shown
  // only for products Apple confirms this person can still have it on
  // (status 2 = eligible). Anything else, including "unknown" or a failed
  // check, shows the plain price: the paywall said "7-day free trial" to an
  // account whose sheet then charged from day one. Apple's sheet still
  // gives the trial to anyone entitled to it.
  const used = new Set<string>();
  if (nativePlatform() === 'ios' && available.length) {
    const ids = available.map((p) => p.product.identifier);
    ids.forEach((id) => used.add(id));
    try {
      const el = await within(P.checkTrialOrIntroductoryPriceEligibility({ productIdentifiers: ids }), 5000, 'eligibility');
      for (const [id, v] of Object.entries(el)) if ((v as { status?: number })?.status === 2) used.delete(id);
    } catch { /* stays hidden */ }
  }
  return available.map((p) => ({
    id: p.identifier,
    title: p.product.title.replace(/\s*\(.*\)\s*$/, ''),
    price: p.product.priceString,
    amount: typeof p.product.price === 'number' ? p.product.price : null,
    currency: typeof p.product.currencyCode === 'string' ? p.product.currencyCode : null,
    trial: (() => {
      // Only what Google Play itself reports: no trial text unless the store has one.
      const ph = (p.product as { defaultOption?: { freePhase?: { billingPeriod?: { unit?: string; value?: number } } | null } | null }).defaultOption?.freePhase?.billingPeriod;
      // App Store: a free introductory offer on the product.
      if (used.has(p.product.identifier)) return null;
      const intro = (p.product as { introPrice?: { price?: number; periodUnit?: string; periodNumberOfUnits?: number; cycles?: number } | null }).introPrice;
      if (intro && intro.price === 0 && intro.periodUnit && intro.periodNumberOfUnits) {
        const n = intro.periodNumberOfUnits * (intro.cycles || 1), u = intro.periodUnit.toLowerCase();
        return u === 'week' ? `${n * 7}-day` : `${n}-${u}`;
      }
      if (!ph?.value || !ph.unit) return null;
      const unit = ph.unit.toLowerCase();
      return unit === 'week' ? `${ph.value * 7}-day` : `${ph.value}-${unit}`;
    })(),
    offers: (() => {
      type Opt = { id?: string; freePhase?: { billingPeriod?: { unit?: string; value?: number } } | null };
      const pr = p.product as { identifier?: string; subscriptionOptions?: Opt[] | null; defaultOption?: Opt | null };
      const opts = pr.subscriptionOptions ?? [];
      const one = (o: Opt) => `${o.id ?? '?'}${o.freePhase?.billingPeriod ? ` (free ${o.freePhase.billingPeriod.value} ${String(o.freePhase.billingPeriod.unit).toLowerCase()})` : ''}`;
      return [`product ${pr.identifier ?? '?'}`, opts.length ? `offers: ${opts.map(one).join(', ')}` : 'offers: none listed', `default: ${pr.defaultOption ? one(pr.defaultOption) : 'none'}`];
    })(),
    period: p.packageType === 'ANNUAL' ? 'year' : p.packageType === 'MONTHLY' ? 'month' : p.packageType === 'WEEKLY' ? 'week' : null,
    raw: p,
  }));
}

/** How quickly a "cancelled" comes back when no sheet was ever shown: nobody reads and closes one this fast. */
const NO_SHEET_MS = 1500;

/** True when the purchase went through; false when the member cancelled the sheet. */
export async function buyPackage(uid: string, pkg: StorePackage): Promise<boolean> {
  const before = configuredFor;
  const { P } = await rc(uid);
  // The keyboard (a password was just typed) must be down before the store's
  // sheet is presented, or iOS can drop the sheet as the keyboard closes.
  try {
    const el = document.activeElement as HTMLElement | null;
    if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) { el.blur(); await new Promise((ok) => setTimeout(ok, 450)); }
  } catch { /* no document */ }
  /** What RevenueCat's own log said, sent to the admin Errors list so a failed purchase can be diagnosed without the phone. */
  const report = (what: string, e?: unknown) => {
    const err = e as { code?: string | number; message?: string; underlyingErrorMessage?: string } | undefined;
    reportIssue(`Store purchase: ${what}`, [
      `platform ${nativePlatform()} · plan ${pkg.id} · signed in for this purchase: ${before !== uid}`,
      err ? `error code ${String(err.code ?? '')} · ${String(err.message ?? '')} · ${String(err.underlyingErrorMessage ?? '')}` : '',
      ...rcLog.slice(-10),
    ].filter(Boolean).join('\n'));
  };

  // The app passes the plan's identifier; RevenueCat's native side looks the
  // plan up again itself for the signed-in account, so the copy priced before
  // the account existed is fine to buy with.
  const raw = pkg.raw as Parameters<typeof P.purchasePackage>[0]['aPackage'];

  for (let attempt = 0; ; attempt++) {
    const started = Date.now();
    try {
      await P.purchasePackage({ aPackage: raw });
      break;
    } catch (e) {
      if (!(e as { userCancelled?: boolean })?.userCancelled) { report('failed', e); throw e; }
      // "Cancelled" at once means the sheet never appeared. Try once more
      // before taking it as the member's answer.
      if (attempt === 0 && Date.now() - started < NO_SHEET_MS) {
        rcLog.push(`WF: purchase cancelled after ${Date.now() - started}ms with no sheet; retrying`);
        report('cancelled at once, no sheet shown (retrying)', e);
        await new Promise((ok) => setTimeout(ok, 700));
        continue;
      }
      if (Date.now() - started < NO_SHEET_MS) report('cancelled at once again after the retry', e);
      return false;
    }
  }
  // The membership lands a few seconds later (store → RevenueCat → server).
  // Same marker a website checkout leaves, so the next screen says the
  // payment is being confirmed instead of showing the paywall again.
  try { sessionStorage.setItem('wf:justPaidAt', String(Date.now())); } catch { /* storage blocked */ }
  // Ask the server to confirm with RevenueCat now, so access does not wait
  // on the webhook. Whatever it answers, the purchase itself succeeded; the
  // waiting screen (MembershipGuard) keeps checking if this was too early.
  // The first request after the store's sheet closes can be lost while the
  // app returns to the front, so one quick second try before moving on.
  const first = await syncMembershipFromServer(6000).catch(() => null);
  if (!first?.access) {
    await new Promise((ok) => setTimeout(ok, 700));
    const second = await syncMembershipFromServer(6000).catch(() => null);
    if (!second?.access) reportIssue('Store purchase: not confirmed by the server straight after buying', `platform ${nativePlatform()} · first ${first ? `${first.status}/${first.access}` : 'no answer'} · second ${second ? `${second.status}/${second.access}` : 'no answer'}`);
  }
  return true;
}

/**
 * Restores this store account's purchases to the signed-in account, then has
 * the server check RevenueCat and write the membership. The answer is the
 * server's: 'active', 'none', or 'unconfirmed' when it could not be checked.
 */
export async function restore(uid: string): Promise<'active' | 'none' | 'unconfirmed'> {
  const { P } = await rc(uid);
  await P.restorePurchases();
  const r = await syncMembershipFromServer();
  if (!r) return 'unconfirmed';
  return r.access ? 'active' : r.status === 'unconfirmed' ? 'unconfirmed' : 'none';
}
