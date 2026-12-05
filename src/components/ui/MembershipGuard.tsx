'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Lock, Star, Crown, Check } from 'lucide-react';
import { getMembershipConfig, getMembershipPlans, peekMembershipConfig } from '@/lib/firestore';
import { startPlanCheckout } from '@/lib/checkout';
import { getPlanBillingPeriods, planHasAnyPrice, getActiveDiscountPercent, applyDiscount } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { isInFreeTrial, hasActiveSubscription, trialIsStripeManaged, signedUpInStoreApp } from '@/lib/membership';
import { syncMembershipFromServer, firstStoreCheckThisSession, storeCheckWorthwhile } from '@/lib/native/storeSync';
import { Card } from './Card';
import { Button } from './Button';
import { VerifyEmailNotice } from './VerifyEmailNotice';
import type { MembershipConfig, MembershipPlan, PlanBillingPeriodMonths } from '@/types';
import { clearSubscribedParam } from '@/lib/purchaseNotice';
import { nativeBillingBlocked } from '@/lib/native/billing';
import { confirmedGrantsFor } from '@/lib/confirmedMembership';
import { NativeMembershipNotice } from './NativeMembershipNotice';

// Pages that are always accessible regardless of membership — account
// management, not "the product" itself. /dashboard is deliberately NOT
// unconditional (see ALWAYS_FREE_PATHS below): under a free trial it's
// meant to be visible immediately (there's no paywall to show yet, the
// trial itself already grants access), but under a paid trial leaving it
// exempt would let a brand-new signup wander the dashboard shell forever
// without ever having to check out — the entire point of copying
// MadMuscles' funnel is a hard paywall right after the quiz.
//
// /support is unconditionally free for the same reason /settings is, only
// more so: the people most likely to need it are the ones this guard is
// actively blocking — a failed payment, a subscription that didn't activate,
// a trial that ended early. The locked screen below literally tells them to
// "contact support", so putting support behind the lock would have made that
// instruction impossible to follow.
const ALWAYS_FREE_PATHS = ['/membership', '/settings', '/messages', '/support', '/notifications', '/profile', '/banned', '/onboarding', '/goals'];

interface Props {
  pathname: string;
  children: React.ReactNode;
}

/**
 * How long to keep waiting for the Stripe webhook after a member returns
 * from a successful checkout. Webhook delivery is normally a second or two;
 * this is the outer bound before we stop claiming it is still coming.
 */
const CONFIRMING_TIMEOUT_MS = 45_000;
const JUST_PAID_KEY = 'wf:justPaidAt';

/**
 * How long to trust that the server copy of the profile is on its way
 * before judging membership from the cached one. Online, the server
 * snapshot follows the cached one within a second or so; this bound only
 * matters offline, where the cached copy is all there will ever be.
 */
// This exists to avoid flashing the paywall at a member whose CACHED
// profile predates their payment. It was 1.2 seconds, which covered a warm
// browser tab and not a cold launch of the installed app: there, Firestore
// has to reconnect and re-attach the token before the live profile arrives,
// and on a phone that took two to four seconds — long enough to judge the
// stale copy, render "Choose a Plan", and then swap to the dashboard when
// the live copy landed. Five seconds covers the slow launches seen so far.
// It is a skeleton, not a splash, so the wait reads as loading; and it is
// skipped entirely offline, where the cached copy is all there will be.
const CACHE_GRACE_MS = 5_000;

/**
 * Stripe sends a paying member back to /profile?subscribed=1. Nothing read
 * that flag, so between the payment landing and the webhook writing
 * membership into Firestore, the guard did what it does for anyone without a
 * membership: it showed them "Members Only — Choose a Plan". Someone who had
 * just typed in their card details was asked to pick a plan again, which
 * reads as "my payment failed" or worse, "I have been charged twice".
 *
 * Recording the moment in sessionStorage (not a URL check) means the state
 * survives the navigation away from /profile — the paywall the member
 * actually hit was on Home, one tab later.
 */
function readJustPaidAt(): number | null {
  try {
    const raw = sessionStorage.getItem(JUST_PAID_KEY);
    return raw ? Number(raw) || null : null;
  } catch { return null; }
}

export function MembershipGuard({ pathname, children }: Props) {
  const { user, profile, profileFromCache } = useAuth();
  const [justPaidAt, setJustPaidAt] = useState<number | null>(null);
  // See CACHE_GRACE_MS. Reset whenever the profile source changes.
  const [cacheGraceOver, setCacheGraceOver] = useState(false);
  useEffect(() => {
    if (!profileFromCache) { setCacheGraceOver(false); return; }
    // Offline there is no live copy coming; judge the cached one now.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { setCacheGraceOver(true); return; }
    const t = setTimeout(() => setCacheGraceOver(true), CACHE_GRACE_MS);
    const offline = () => setCacheGraceOver(true);
    window.addEventListener('offline', offline);
    return () => { clearTimeout(t); window.removeEventListener('offline', offline); };
  }, [profileFromCache]);
  // Seeded from the last launch, so the guard usually has its answer before
  // the network is even consulted. A fresh read still runs below.
  const [config, setConfig] = useState<MembershipConfig | null>(() => peekMembershipConfig());
  const [loaded, setLoaded] = useState(() => peekMembershipConfig() !== null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Stamp the marker as soon as we land back from checkout, then tick so the
  // waiting state re-evaluates and eventually times out on its own.
  useEffect(() => {
    try {
      if (new URLSearchParams(window.location.search).get('subscribed') === '1' && !readJustPaidAt()) {
        sessionStorage.setItem(JUST_PAID_KEY, String(Date.now()));
      }
    } catch { /* private mode — fall through to the normal paywall */ }
    setJustPaidAt(readJustPaidAt());
    // Now that everything which needed the flag has read it, take it out of
    // the address bar. It used to sit there for the whole visit, so anything
    // that reloaded the page — confirming an email code does exactly that —
    // looked like a fresh arrival from checkout and re-fired the "payment
    // received" toast and its Purchase conversion event.
    //
    // This is deliberately the LAST reader: MembershipGuard lives in the
    // layout and the toast components live in the pages beneath it, and
    // React runs child effects before parent ones. Clearing it from a child
    // would remove the flag before this effect could stamp the marker, and
    // the member would get the paywall flashed at them while Stripe's
    // webhook was still in flight. Moving this call is not safe.
    clearSubscribedParam();
  }, [pathname]);

  // The server's own confirmation counts even before the profile has loaded
  // (lib/confirmedMembership); once it has, the profile already carries it.
  const paidNow = hasActiveSubscription(profile) || confirmedGrantsFor(user?.uid);
  useEffect(() => {
    // Membership arrived — the wait is over, and the marker must not linger
    // into a later session where it would mask a genuine lapse.
    if (paidNow) {
      try { sessionStorage.removeItem(JUST_PAID_KEY); } catch { /* ignore */ }
      setJustPaidAt(null);
      return;
    }
    if (justPaidAt === null) return;
    const remaining = CONFIRMING_TIMEOUT_MS - (Date.now() - justPaidAt);
    if (remaining <= 0) return;
    const t = setTimeout(() => setJustPaidAt(readJustPaidAt() ? Date.now() - CONFIRMING_TIMEOUT_MS - 1 : null), remaining);
    return () => clearTimeout(t);
  }, [justPaidAt, paidNow]);

  // Store purchases (App Store / Google Play). The webhook normally writes
  // the membership within a second or two; these make access not depend on
  // it. While a purchase made in this session is unconfirmed, the server is
  // asked to check RevenueCat every few seconds; the profile listener then
  // delivers the membership and `paidNow` ends the wait.
  const inStoreApp = nativeBillingBlocked();
  const waitingOnStore = inStoreApp && justPaidAt !== null && !paidNow && !!user;
  const stillInWindow = justPaidAt !== null && Date.now() - justPaidAt < CONFIRMING_TIMEOUT_MS;
  useEffect(() => {
    if (!waitingOnStore || !stillInWindow) return;
    // At once, then every three seconds, and again the moment the app comes
    // back to the front (the store's sheet puts it in the background). A
    // confirmed answer unlocks straight away (lib/confirmedMembership).
    let busy = false;
    const check = () => { if (busy) return; busy = true; void syncMembershipFromServer(6000).finally(() => { busy = false; }); };
    check();
    const t = setInterval(check, 3000);
    const onShow = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('focus', onShow);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onShow); window.removeEventListener('focus', onShow); };
  }, [waitingOnStore, stillInWindow]);

  // Once per app session, and only where a store membership may be out of
  // date (see storeCheckWorthwhile): a missed renewal or first purchase is
  // picked up on opening the app instead of leaving the member on the plans.
  useEffect(() => {
    if (!user || !profile || profileFromCache) return;
    const m = profile.membership as { source?: string; expiresAt?: unknown } | undefined;
    const exp = (m?.expiresAt as { toDate?: () => Date } | undefined)?.toDate?.() ?? (m?.expiresAt ? new Date(m.expiresAt as string) : null);
    const expiresAtMs = exp && !isNaN(exp.getTime()) ? exp.getTime() : null;
    const worthwhile = storeCheckWorthwhile({
      paying: paidNow, staff: profile.role === 'admin' || profile.role === 'trainer', source: m?.source, expiresAtMs,
      storeSignup: signedUpInStoreApp(profile.signupPlatform), inApp: inStoreApp, now: Date.now(),
    });
    if (worthwhile && firstStoreCheckThisSession(user.uid)) void syncMembershipFromServer();
  }, [user, profile, profileFromCache, paidNow, inStoreApp]);

  useEffect(() => {
    let cancelled = false;
    // Deliberately NOT setLoaded(false): blanking a config we already have
    // would put the whole app back behind a splash to re-fetch something
    // that has not changed.
    setLoadFailed(false);
    getMembershipConfig()
      .then((cfg) => { if (!cancelled) setConfig(cfg); })
      .catch(() => { if (!cancelled) setLoadFailed(true); })
      .finally(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, [attempt]);

  // Staff and paying members never wait on the config read — their access
  // does not depend on it. Everyone else does. This used to render children
  // while loading AND on any config error, which made the paywall fail OPEN:
  // block the config document (DevTools, a flaky link) and every locked
  // route rendered in full for a non-paying account. A gate that opens when
  // it can't tell is not a gate.
  const isStaff = profile?.role === 'admin' || profile?.role === 'trainer';
  const isFreePath = ALWAYS_FREE_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'));
  const paying = paidNow;

  if (!loaded) {
    if (isStaff || paying || isFreePath) return <>{children}</>;
    return <GuardSkeleton />;
  }

  // The profile on screen is last visit's cached copy and the server has
  // not spoken yet. For a member who paid since — or on any device that
  // has an older profile on disk — that copy says "no membership", and
  // judging it now flashed the full paywall at a paying member for the
  // second or two before the live document arrived. Stay on the brand
  // splash the layout was already showing; the wait is bounded so an
  // offline device still gets an answer (the cached one, which is all
  // it has).
  if (profileFromCache && !cacheGraceOver && !isStaff && !paying && !isFreePath) {
    // A skeleton, not the brand splash. Both are a wait, but a skeleton
    // reads as "this screen is loading" while a full-screen splash reads as
    // "the app restarted", which is what made this feel broken.
    return <GuardSkeleton />;
  }

  if (loadFailed) {
    if (isStaff || paying || isFreePath) return <>{children}</>;
    return (
      <div className="px-4 pt-10 max-w-sm mx-auto text-center">
        <Card className="p-6 space-y-3">
          <p className="text-sm text-white font-semibold">Couldn&apos;t check your membership</p>
          <p className="text-xs text-text-secondary">Your connection dropped while loading. Try again.</p>
          <Button fullWidth onClick={() => setAttempt((n) => n + 1)}>Retry</Button>
        </Card>
      </div>
    );
  }

  // Waiting on the webhook after a real payment. Never show the paywall to
  // someone who just paid — say what is happening instead.
  const awaitingWebhook = justPaidAt !== null && Date.now() - justPaidAt < CONFIRMING_TIMEOUT_MS;
  if (awaitingWebhook && !paying && !isStaff && !isFreePath) return <ConfirmingPayment />;
  // A store purchase went through in this session and is still not confirmed
  // after the wait. Never the plans and a buy button: say so, and let them
  // check again. (A card payment on the website keeps its existing behaviour.)
  if (waitingOnStore && !paying && !isStaff && !isFreePath) return <StillConfirming />;

  // No config or membership disabled → free access
  if (!config || !config.enabled) return <>{children}</>;

  // Admins/trainers always bypass
  if (isStaff) return <>{children}</>;

  // Check if user has active membership
  // Active coaching is a higher-priced add-on tier, not an alternative to
  // membership — it grants at least everything a regular membership does.
  const hasMembership = paidNow;

  const trialDays = config?.trialDays ?? 0;
  const inTrialWindow = isInFreeTrial(config, profile?.createdAt, profile?.signupPlatform);
  // Mirrors verifyFeatureAccess server-side: the trial window only counts
  // once the address is verified. Inside the window but unverified, show the
  // verify screen instead of the paywall — the fix is one click in their
  // inbox, not a purchase.
  const emailVerified = !!user?.emailVerified;
  const inTrial = inTrialWindow && emailVerified;

  if (hasMembership || inTrial) return <>{children}</>;

  if (inTrialWindow && !emailVerified) {
    const freePaths = [...ALWAYS_FREE_PATHS, '/dashboard'];
    const isFree = freePaths.some(p => pathname === p || pathname.startsWith(p + '/'));
    if (!isFree) return <VerifyEmailNotice variant="screen" />;
    return <>{children}</>;
  }

  // Full lock — block everything except safe paths
  if (config.fullLock) {
    // /dashboard stays reachable only when there IS a free window to be in.
    // Under either Stripe-managed mode there isn't one — access comes solely
    // from checking out — so leaving the dashboard exempt let a non-subscriber
    // sit in the app shell indefinitely and never be sent to checkout, which
    // is the entire funnel the mode exists to create.
    const freePaths = trialIsStripeManaged(config) ? ALWAYS_FREE_PATHS : [...ALWAYS_FREE_PATHS, '/dashboard'];
    const isFree = freePaths.some(p => pathname === p || pathname.startsWith(p + '/'));
    if (!isFree && nativeBillingBlocked()) return <NativeMembershipNotice />;
    if (!isFree) return <LockedScreen trialDays={trialDays} paidTrialEnabled={!!config.paidTrialEnabled} cardUpFrontTrial={!!config.cardUpFrontTrial} trialPriceCents={config.trialPriceCents} discountPercent={getActiveDiscountPercent(config)} alreadyUsedTrial={!!profile?.trialUsedAt} />;
  }

  return <>{children}</>;
}

/** Shown to non-members while the membership config loads. Reads as loading, not broken. */
function ConfirmingPayment() {
  return (
    <div className="px-4 pt-16 max-w-sm mx-auto text-center">
      <Card className="p-6 space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-accent-muted flex items-center justify-center mx-auto">
          <Check className="w-6 h-6 text-accent" />
        </div>
        <p className="text-sm text-white font-semibold">Payment received — setting up your access</p>
        <p className="text-xs text-text-secondary">
          This usually takes a few seconds. You don&apos;t need to pay again.
        </p>
        <div className="h-1 w-full bg-white/5 rounded overflow-hidden">
          <div className="h-full w-1/3 bg-accent/60 animate-pulse rounded" />
        </div>
      </Card>
    </div>
  );
}

/** A store purchase that the server has not confirmed yet: a way to check again, never a buy button. */
function StillConfirming() {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const check = async () => {
    if (busy) return;
    setBusy(true); setNote(null);
    const r = await syncMembershipFromServer();
    // On success the membership arrives through the profile and this screen is replaced.
    if (!r) setNote('We could not reach the server. Check your connection and try again.');
    else if (!r.access) setNote(r.status === 'unconfirmed' ? 'We could not check just now. Try again in a moment.' : 'Not confirmed yet. This can take a few minutes; try again shortly.');
    setBusy(false);
  };
  return (
    <div className="px-4 pt-16 max-w-sm mx-auto text-center">
      <Card className="p-6 space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-accent-muted flex items-center justify-center mx-auto">
          <Check className="w-6 h-6 text-accent" />
        </div>
        <p className="text-sm text-white font-semibold">We&apos;re still confirming your purchase</p>
        <p className="text-xs text-text-secondary">You don&apos;t need to pay again. Your access opens as soon as the store confirms it.</p>
        <Button fullWidth onClick={check} disabled={busy}>{busy ? 'Checking…' : 'Check again'}</Button>
        {note && <p className="text-xs text-text-secondary" role="status">{note}</p>}
        <a href="/support" className="block text-xs font-semibold text-accent">Contact support</a>
      </Card>
    </div>
  );
}

function GuardSkeleton() {
  return (
    <div className="px-4 pt-6 space-y-3" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading…</span>
      <div className="h-8 w-2/3 rounded-lg bg-white/5 animate-pulse" />
      <div className="h-40 w-full rounded-2xl bg-white/5 animate-pulse" />
      <div className="h-11 w-full rounded-xl bg-white/5 animate-pulse" />
    </div>
  );
}

function LockedScreen({ trialDays, paidTrialEnabled, cardUpFrontTrial, trialPriceCents, discountPercent, alreadyUsedTrial }: { trialDays: number; paidTrialEnabled: boolean; cardUpFrontTrial: boolean; trialPriceCents?: number; discountPercent: number; alreadyUsedTrial: boolean }) {
  const { user } = useAuth();
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  // Distinct from "no plans": this screen is the moment of purchase intent,
  // and it previously rendered "Already a member? Contact support for
  // access." for the entire duration of the plans fetch, because loading and
  // empty were the same state. Someone who had just decided to pay was told
  // to email support instead. Loading now shows plan-shaped skeletons; the
  // support card is reserved for a genuinely empty list.
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansFailed, setPlansFailed] = useState(false);
  const [subscribingId, setSubscribingId] = useState<string | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState<Record<string, PlanBillingPeriodMonths>>({});
  const trialPrice = ((trialPriceCents ?? 100) / 100).toFixed(2);
  // A user who already used their trial (free or paid) gets none of the
  // trial copy or CTAs a first-timer sees — trialUsedAt, set once by the
  // webhook the first time either kind fires, is the single source of
  // truth for that, same as everywhere else this trial state is checked.
  const effectiveTrialDays = alreadyUsedTrial ? 0 : trialDays;
  // This heading used to name a price, taken from the featured plan. That is
  // fine with one plan and wrong with several: it printed "then $49.00/mo"
  // directly above three cards charging three different amounts, so someone
  // about to choose the $19 tier read the $49 figure as theirs. The member is
  // the one picking the price here, so the shared copy states the mechanism
  // and each card states its own price and trial line.

  useEffect(() => {
    let alive = true;
    getMembershipPlans()
      .then((p) => { if (alive) setPlans(p.filter((x) => x.active && planHasAnyPrice(x))); })
      .catch(() => { if (alive) setPlansFailed(true); })
      .finally(() => { if (alive) setPlansLoading(false); });
    return () => { alive = false; };
  }, []);

  async function handleSubscribe(planId: string) {
    if (!user) return;
    const plan = plans.find((p) => p.id === planId);
    const defaultMonths = plan ? getPlanBillingPeriods(plan)[0]?.months : undefined;
    setSubscribingId(planId);
    const err = await startPlanCheckout(user, planId, selectedPeriod[planId] ?? defaultMonths ?? 1);
    if (err) {
      toast.error(err);
      setSubscribingId(null);
    }
  }

  return (
    // Top-aligned with padding, NOT justify-center. A centred flex column
    // whose content is taller than its box overflows in both directions — so
    // with three plan cards the lock icon was pushed ABOVE the container and
    // sat underneath the email-verification banner. Centring only ever suited
    // the one-plan case, and this screen is tall by design.
    <div className="flex flex-col items-center px-4 pt-6 pb-10">
      <div className="text-center max-w-sm w-full mb-5">
        <div className="w-16 h-16 rounded-2xl bg-accent-muted flex items-center justify-center mx-auto mb-4">
          <Lock className="w-8 h-8 text-accent" />
        </div>
        <div className="flex items-center justify-center gap-1 mb-3">
          <Star className="w-4 h-4 text-accent" fill="currentColor" />
          <span className="text-xs font-bold text-accent uppercase tracking-wide">Members Only</span>
        </div>
        <h3 className="text-xl font-black text-white mb-2">Choose a Plan</h3>
        {/* With several plans on screen the member picks the price, so this
            line must not quote one. It states the trial and points at the
            cards; each card carries its own price and its own trial line. */}
        <p className="text-text-secondary text-sm">
          {effectiveTrialDays <= 0
            ? 'This platform is for active members. Pick a plan below to unlock full access.'
            : paidTrialEnabled
              ? <>Get {effectiveTrialDays} days for ${trialPrice}. Pick a plan below — after the {effectiveTrialDays} days, that plan&apos;s price applies.</>
              : cardUpFrontTrial
                ? <>Free for {effectiveTrialDays} days. Pick a plan below — you won&apos;t be charged until the {effectiveTrialDays} days are up, and you can cancel any time before then.</>
                : <>Free for {effectiveTrialDays} days. Pick a plan below to unlock full access.</>}
        </p>
      </div>

      {plansLoading ? (
        <div className="grid gap-3 w-full max-w-sm" aria-busy="true" aria-label="Loading plans">
          {[0, 1].map((i) => (
            <Card key={i} className="p-6">
              <div className="animate-pulse space-y-3">
                <div className="h-4 w-24 bg-white/10 rounded" />
                <div className="h-8 w-32 bg-white/10 rounded" />
                <div className="h-3 w-full bg-white/5 rounded" />
                <div className="h-3 w-5/6 bg-white/5 rounded" />
                <div className="h-10 w-full bg-white/10 rounded-xl mt-4" />
              </div>
            </Card>
          ))}
        </div>
      ) : plans.length === 0 ? (
        <Card className="p-6 text-center max-w-sm w-full space-y-3">
          {plansFailed ? (
            <>
              <p className="text-sm text-white">We couldn&apos;t load the plans.</p>
              <p className="text-xs text-text-tertiary">This is usually a connection blip.</p>
              <Button fullWidth variant="secondary" onClick={() => window.location.reload()}>Try again</Button>
            </>
          ) : (
            <p className="text-xs text-text-tertiary">Already a member? Contact support for access.</p>
          )}
        </Card>
      ) : (
        // Was a single narrow (max-w-sm) stacked column, and unlike the
        // landing page's own pricing cards, showed no feature list, no
        // "Most Popular" badge, and no discount strike-through — so a user
        // hitting this wall after signup had no way to see what they were
        // actually about to buy, and no way back to the landing page to
        // check. Mirrors the landing page's card content exactly; grid
        // (not a forced stack) so plans sit side by side once there's room.
        <div className={`grid gap-4 items-stretch w-full ${
          plans.length >= 3 ? 'max-w-4xl sm:grid-cols-2 lg:grid-cols-3' : plans.length === 2 ? 'max-w-2xl sm:grid-cols-2' : 'max-w-sm'
        }`}>
          {plans.map((plan, i) => {
            const periods = getPlanBillingPeriods(plan);
            const period = selectedPeriod[plan.id] ?? periods[0]?.months ?? 1;
            const active = periods.find((p) => p.months === period) ?? periods[0];
            // Same admin-set mostPopular flag the landing page uses, same
            // fallback-to-first-plan when nobody's explicitly chosen one.
            const isFeatured = plans.some((p) => p.mostPopular) ? !!plan.mostPopular : i === 0;
            return (
              <Card key={plan.id} className={`relative p-5 h-full flex flex-col ${isFeatured ? 'border-2 border-accent' : 'border-accent/20'}`}>
                {isFeatured && (
                  <div className="absolute -top-3 left-4 px-2.5 py-0.5 bg-accent rounded-full">
                    <span className="text-[10px] font-bold text-black uppercase tracking-wide">Most Popular</span>
                  </div>
                )}
                {discountPercent > 0 && (
                  <div className="absolute -top-3 right-4 px-2.5 py-0.5 bg-danger rounded-full">
                    <span className="text-[10px] font-bold text-white">{discountPercent}% OFF 1ST</span>
                  </div>
                )}
                <p className="text-sm font-bold text-white">{plan.name}</p>
                <div className="flex items-baseline gap-1.5 mt-1">
                  {discountPercent > 0 ? (
                    <>
                      <span className="text-2xl font-black text-white">${applyDiscount(active.price, discountPercent).toFixed(2)}</span>
                      <span className="text-sm text-text-tertiary line-through">${active.price.toFixed(2)}</span>
                    </>
                  ) : (
                    <span className="text-2xl font-black text-white">${active.price.toFixed(2)}</span>
                  )}
                  <span className="text-sm font-medium text-text-secondary">{active.months === 1 ? '/mo' : ` / ${active.months}mo`}</span>
                </div>
                {/* The coupon created at checkout is deliberately
                    duration:'once' (see plan-checkout/route.ts for why no
                    other coupon shape fits) — so this discount applies to
                    the first payment only. Saying so explicitly: showing
                    the discounted figure as if it were the ongoing rate is
                    how a customer ends up surprised by a full-price charge
                    next cycle and disputes it. */}
                {discountPercent > 0 && (
                  <p className="text-[11px] text-text-tertiary mt-0.5">
                    First payment only — renews at ${active.price.toFixed(2)}{active.months === 1 ? '/mo' : ` / ${active.months}mo`}
                  </p>
                )}
                {effectiveTrialDays > 0 && (
                  <p className="text-[11px] text-accent mt-1 font-medium">
                    {paidTrialEnabled
                      ? `$${trialPrice} for ${effectiveTrialDays} days, then this price applies`
                      : cardUpFrontTrial
                        // Says the card part out loud. "No payment required"
                        // would be a straight lie in this mode, and finding
                        // out at the card form is how you lose someone's
                        // trust at the exact moment you need it.
                        ? `Free for ${effectiveTrialDays} days — card required, cancel anytime`
                        : `${effectiveTrialDays}-day free trial, no payment required`}
                  </p>
                )}
                {plan.description && <p className="text-xs text-text-secondary mt-2 leading-relaxed">{plan.description}</p>}
                {periods.length > 1 && (
                  <div className="flex gap-1.5 mt-3 flex-wrap">
                    {periods.map((p) => (
                      <button
                        key={p.months}
                        onClick={() => setSelectedPeriod((s) => ({ ...s, [plan.id]: p.months }))}
                        className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border transition-colors ${p.months === period ? 'bg-accent text-black border-accent' : 'bg-surface-elevated text-text-secondary border-border'}`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                )}
                {plan.features.length > 0 && (
                  <ul className="mt-4 space-y-2">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-center gap-2 text-xs text-text-secondary">
                        <Check className="w-3.5 h-3.5 text-accent flex-shrink-0" /> {f}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-auto pt-4">
                  <Button fullWidth onClick={() => handleSubscribe(plan.id)} loading={subscribingId === plan.id}>
                    <Crown className="w-4 h-4" /> {subscribingId === plan.id ? 'Opening Checkout…' : effectiveTrialDays <= 0 ? 'Subscribe Now' : paidTrialEnabled ? `Start for $${trialPrice}` : 'Start Free Trial'}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
