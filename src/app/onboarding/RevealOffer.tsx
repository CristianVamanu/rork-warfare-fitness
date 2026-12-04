'use client';

import { nativeBillingBlocked, storeOnboardingEnabled } from '@/lib/native/billing';
import { preloadedPackages, storeName, type StorePackage } from '@/lib/native/purchases';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, ChevronRight, Loader2, Sparkles, Lock, Eye, EyeOff } from 'lucide-react';
import { passwordProblem } from '@/lib/passwordSetup';
import { getMembershipConfig, getMembershipPlans, getSystemConfig } from '@/lib/firestore';
import { freePlanConfig } from '@/lib/freePlan';
import { getPlanBillingPeriods, planHasAnyPrice, getActiveDiscountPercent, applyDiscount } from '@/lib/utils';
import { formatMoney } from '@/lib/trialReminder';
import { offerWords, revealCopy, whyThisFits, athleteLabel, firstName, shortProgramName, type OfferWords, type Blocker } from '@/lib/onboardingIntake';
import type { MatchedProgram } from '@/lib/programMatch';
import type { MembershipConfig, MembershipPlan, FitnessGoal, EquipmentType, ExperienceLevel } from '@/types';
import type { WeightGoalTimeline } from '@/lib/tdee';

/**
 * The reveal, before the account exists.
 *
 * This is the page the quiz was for. It names the person, names the
 * program their answers earned, says why in their own terms, shows the
 * offer in plain figures, and asks for one thing: a password, on the
 * same screen as the button. The
 * account is created only when they press the button, by the same
 * handleFinish the quiz has always used, and the program enrolled is the
 * one on this screen — never a second match.
 *
 * No membership configured, or no plan with a price: the offer block is
 * absent and the button simply starts training, which is what the old
 * account step did.
 */

export interface RevealOfferProps {
  name: string;
  goal: FitnessGoal | null;
  equipment: EquipmentType | null;
  experience: ExperienceLevel | null;
  trainingDays: number | null;
  blocker: Blocker | null;
  trainingFor: import('@/lib/onboardingIntake').TrainingFor | null;
  match: MatchedProgram | null;
  matchState: 'idle' | 'loading' | 'ready' | 'failed';
  options: MatchedProgram[];
  onPick: (p: MatchedProgram) => void;
  timeline: WeightGoalTimeline | null;
  weightUnit: 'kg' | 'lbs';
  busy: boolean;
  error: string | null;
  /** The plan clicked on the landing page, if any. Wins over the default pick. */
  preferredPlanId?: string | null;
  /** The account's email, asked here beside the password. */
  email: string;
  onEmail: (v: string) => void;
  /** "Email me about my program and training tips." */
  optIn: boolean;
  onOptIn: (v: boolean) => void;
  /** The sign-up error's code, when there is one, so "already has an account" can offer sign-in. */
  errorCode?: string | null;
  /** True when the account already exists and only the payment is left (store sheet closed, or a payment that failed): no password is asked again. */
  accountCreated?: boolean;
  /** "Not now", offered once the account exists: into the app without paying. */
  onSkip?: () => void;
  /** Called with the password; the parent creates the account and, when the offer says so, goes to checkout. */
  onStart: (password: string, plan: { id: string; months: 1 | 3 | 6 | 12 } | null, offer: OfferWords, storePackage?: StorePackage | null) => void;
}

/** The offer when the plan is sold by the App Store or Google Play: the store's price, and a trial only when the store offers one. */
function storeOffer(pkg: StorePackage | null, trialDays: number): OfferWords {
  if (!pkg) return { kind: 'none', button: 'Start training', line: '', boxes: [], checkout: false };
  const price = `${pkg.price}${pkg.period === 'year' ? '/year' : pkg.period === 'month' ? '/month' : ''}`;
  const subs = storeName() === 'Google Play' ? 'Google Play' : 'your Apple Account';
  if (pkg.trial) {
    const span = trialDays > 0 ? `${trialDays} days` : 'your trial';
    return {
      kind: 'store',
      // The price sits in the button itself, beside the trial: Apple rejects
      // paywalls where the free trial is louder than what is charged after it.
      button: trialDays > 0 ? `${trialDays} days free, then ${price}` : `Free trial, then ${price}`,
      line: `Free for ${span} · then ${price} · cancel anytime`,
      boxes: [
        { title: 'Today', body: 'Nothing charged. Your program loaded, day one ready.' },
        { title: trialDays > 0 ? `Days 1–${trialDays}` : 'Your trial', body: `Train. Log. Cancel any time in ${subs}.` },
        { title: trialDays > 0 ? `Day ${trialDays + 1}` : 'After it', body: `${price} begins unless you cancelled.` },
      ],
      checkout: true,
    };
  }
  return {
    kind: 'store',
    button: `Subscribe · ${price}`,
    line: `${price} · cancel anytime`,
    boxes: [
      { title: 'Today', body: 'Full access. Your program loaded, day one ready.' },
      { title: 'Every session', body: 'Logged, progressed, counted.' },
      { title: 'Any time', body: `Cancel in ${subs}.` },
    ],
    checkout: true,
  };
}

/** The program's short name as it reads after "you're a": "The Warpath" becomes "Warpath". */
const athleteOf = (programName: string) => shortProgramName(programName).replace(/^the\s+/i, '');

export function RevealOffer(p: RevealOfferProps) {
  const [cfg, setCfg] = useState<MembershipConfig | null>(null);
  const [plan, setPlan] = useState<MembershipPlan | null>(null);
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [copy, setCopy] = useState(() => revealCopy(null));
  const [loaded, setLoaded] = useState(false);
  const [freePlanOn, setFreePlanOn] = useState(false);
  // The account's password, chosen here before any payment (the owner's rule:
  // nobody pays into an account they cannot sign back in to).
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [pwNote, setPwNote] = useState<string | null>(null);
  const [emailNote, setEmailNote] = useState<string | null>(null);
  // Inside the phone apps the same plan cards are sold through the App
  // Store / Google Play, at the store's own price (see storeOffer below).
  const sellsInStore = storeOnboardingEnabled();
  const [storePkgs, setStorePkgs] = useState<StorePackage[]>([]);
  /** The store package that sells this plan: monthly plan ↔ monthly package, yearly ↔ yearly. */
  const pkgIn = (list: StorePackage[], pl: MembershipPlan | null): StorePackage | null => {
    const m = pl ? getPlanBillingPeriods(pl)[0]?.months : undefined;
    return (m === 1 ? list.find((x) => x.period === 'month') : m === 12 ? list.find((x) => x.period === 'year') : undefined) ?? null;
  };

  useEffect(() => {
    let alive = true;
    Promise.all([
      getMembershipConfig().catch(() => null),
      getMembershipPlans().catch(() => [] as MembershipPlan[]),
      getSystemConfig().catch(() => null),
      // '' = no account yet; the store still prices the plans for this phone.
      // Capped at six seconds: a store that will not answer must not hold the
      // screen; it then behaves as it did before the apps sold anything.
      sellsInStore
        ? Promise.race([preloadedPackages(), new Promise<StorePackage[]>((ok) => setTimeout(() => ok([]), 6000))])
        : Promise.resolve([] as StorePackage[]),
    ]).then(([c, plans, sys, pkgs]) => {
      if (!alive) return;
      setCfg(c);
      setStorePkgs(pkgs);
      // Inside the phone apps only what the store sells is shown, never the
      // website's checkout (store payment rules). No store plans loaded, or
      // an app build without store billing: no plan, no price, and the
      // button just creates the account and starts training.
      const live = nativeBillingBlocked()
        ? plans.filter((x) => x.active && planHasAnyPrice(x) && pkgIn(pkgs, x))
        : plans.filter((x) => x.active && planHasAnyPrice(x));
      // Lead with the lowest price a person can start on, so the number on
      // this screen is never the yearly total by surprise. The yearly plan
      // is offered beside it as the saver, and a plan clicked on the landing
      // page still wins.
      const cheapestFirst = [...live].sort((a, b) => (getPlanBillingPeriods(a)[0]?.price ?? 0) - (getPlanBillingPeriods(b)[0]?.price ?? 0));
      setPlans(cheapestFirst);
      setPlan(
        (p.preferredPlanId ? live.find((x) => x.id === p.preferredPlanId) : undefined)
        ?? cheapestFirst[0] ?? null,
      );
      setCopy(revealCopy(sys as { onboardingCopy?: { whyPrice?: unknown; offerStack?: unknown } } | null));
      const fp = freePlanConfig(sys as Parameters<typeof freePlanConfig>[0]);
      setFreePlanOn(fp.enabled && fp.offers.length > 0);
    }).finally(() => { if (alive) setLoaded(true); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.preferredPlanId]);

  const period = plan ? getPlanBillingPeriods(plan)[0] : undefined;
  const discount = getActiveDiscountPercent(cfg);
  // The plan's own currency, the same one Stripe charges in (plan-checkout).
  const pkg = sellsInStore ? pkgIn(storePkgs, plan) : null;
  // In the apps every figure is the store's, in the store's currency.
  const money = (major: number) => formatMoney(Math.round(major * 100), (sellsInStore ? storePkgs[0]?.currency : null) ?? plan?.currency ?? 'USD');
  const priceOf = (pl: MembershipPlan, fallback: number) => (sellsInStore ? pkgIn(storePkgs, pl)?.amount : null) ?? fallback;
  const trialDays = pkg?.trial ? Number(/^(\d+)-day$/.exec(pkg.trial)?.[1] ?? 0) : 0;
  const offer = sellsInStore ? storeOffer(pkg, trialDays) : offerWords(cfg, period ? { price: period.price, months: period.months } : null);
  const freeDays = sellsInStore ? trialDays : (cfg?.trialDays ?? 7);
  const hasTrial = sellsInStore ? !!pkg?.trial : (offer.kind === 'free-trial' || offer.kind === 'card-trial');
  const first = firstName(p.name);
  const label = athleteLabel(p.goal, p.trainingFor);
  const showing = p.matchState === 'ready' && !!p.match;
  const reasons = p.match ? whyThisFits({
    goal: p.goal, equipment: p.equipment, experience: p.experience, trainingDays: p.trainingDays,
    blocker: p.blocker, programName: shortProgramName(p.match.name), commitment: p.match.marketing?.commitment,
  }) : [];
  // In the apps the button waits for the store's plans: pressed earlier, it
  // would create the account without ever showing the offer.
  const waitingForStore = sellsInStore && !loaded;

  // The account is made with the password typed on this screen, then the
  // offer's checkout or store sheet opens straight after.
  function start() {
    if (p.busy || waitingForStore) return;
    if (!p.accountCreated && !/^\S+@\S+\.\S+$/.test(p.email.trim())) {
      setEmailNote('Enter your email address first.');
      const el = document.getElementById('reveal-email') as HTMLInputElement | null;
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.focus({ preventScroll: true });
      return;
    }
    const problem = p.accountCreated ? null : passwordProblem(password);
    if (problem) {
      setPwNote(`Set a password first. ${problem}`);
      const el = document.getElementById('reveal-password') as HTMLInputElement | null;
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.focus({ preventScroll: true });
      return;
    }
    // Keyboard down now, seconds before the store's sheet: iOS can dismiss a
    // purchase sheet that is presented while the keyboard is still closing.
    (document.activeElement as HTMLElement | null)?.blur?.();
    p.onStart(password, plan && period ? { id: plan.id, months: period.months } : null, offer, pkg);
  }

  // The price sits directly above the Start button: nobody is asked to
  // start before they have seen what it costs afterwards.
  const planPicker = loaded && offer.kind !== 'none' && plan && period ? (
    <div>
              <p className="wf-readout text-[10px] font-bold text-accent">
                {hasTrial ? (freeDays > 0 ? `After your ${freeDays} free days${offer.kind === 'free-trial' ? ', if you stay' : ''}` : 'After your free trial') : 'Choose your plan'}
              </p>
              <div className="mt-3 space-y-2" role="radiogroup" aria-label="Plan">
                {plans.map((pl) => {
                  const per = getPlanBillingPeriods(pl)[0];
                  if (!per) return null;
                  const on = pl.id === plan.id;
                  const monthlyBase = getPlanBillingPeriods(plans[0])[0];
                  const price = priceOf(pl, per.price);
                  const perMonth = price / per.months;
                  const saved = per.months > 1 && monthlyBase?.months === 1 ? priceOf(plans[0], monthlyBase.price) * per.months - price : 0;
                  return (
                    <button
                      key={pl.id} type="button" role="radio" aria-checked={on} onClick={() => setPlan(pl)}
                      className={`w-full text-left rounded-2xl border p-4 flex items-center gap-3 transition ${on ? 'border-accent bg-accent/[0.08]' : 'border-white/10 bg-surface'}`}
                    >
                      <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${on ? 'border-accent' : 'border-white/25'}`}>
                        {on && <span className="w-2.5 h-2.5 rounded-full bg-accent" />}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-black text-white">{pl.name}</span>
                          <span className="px-2 py-0.5 rounded-full border border-white/15 text-[10px] font-bold text-text-secondary uppercase tracking-wide">
                            {per.months === 1 ? 'Monthly' : per.months === 12 ? 'Yearly' : `Every ${per.months} months`}
                          </span>
                          {saved > 0 && <span className="px-2 py-0.5 rounded-full bg-accent text-black text-[10px] font-bold">Save {money(Math.round(saved))}</span>}
                        </span>
                        <span className="block text-[12px] text-text-secondary mt-1">
                          {per.months === 1 ? 'Pay month by month. Cancel anytime.' : `One payment of ${money(price)} a year. Works out at ${money(perMonth)} a month.`}
                        </span>
                      </span>
                      <span className="text-right flex-shrink-0">
                        <span className="block text-lg font-black text-white tabular-nums leading-none">{(sellsInStore ? pkgIn(storePkgs, pl)?.price : null) ?? money(price)}</span>
                        <span className="block text-[11px] text-text-tertiary mt-1">{per.months === 1 ? 'per month' : per.months === 12 ? 'per year' : `per ${per.months} months`}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[12px] text-text-secondary mt-3 text-center">
                {sellsInStore
                  ? (hasTrial
                    ? <><b className="text-white">Nothing to pay today.</b> {pkg?.price} {pkg?.period === 'year' ? 'a year' : 'a month'} starts after your free trial unless you cancel. {storeName() === 'Google Play' ? 'Google Play' : 'Apple'} asks you to confirm first.</>
                    : <>Paid through {storeName()}. Cancel anytime in your subscriptions.</>)
                  : offer.kind === 'card-trial'
                  ? <><b className="text-white">Nothing to pay today.</b> A card is needed to start. {money(period.price)} {period.months === 1 ? 'a month' : period.months === 12 ? 'a year' : `every ${period.months} months`} starts after your {freeDays} free days unless you cancel.</>
                  : offer.kind === 'free-trial'
                  ? <><b className="text-white">Nothing to pay today and no card needed.</b> You only choose and pay if you decide to stay.</>
                  : offer.kind === 'paid-trial'
                    ? <>Today you pay {money((cfg?.trialPriceCents ?? 100) / 100)}. The plan price starts after {cfg?.trialDays ?? 30} days.</>
                    : discount > 0 ? <>First payment {money(applyDiscount(period.price, discount))}, {discount}% off. Cancel in the app anytime.</> : <>Cancel in the app anytime.</>}
              </p>
            </div>
  ) : null;

  const cta = (
    <div className="space-y-3" id="reveal-cta">
      {planPicker}
      {!p.accountCreated && (
      <div>
        <label htmlFor="reveal-email" className="block text-sm font-bold text-white mb-2">Create your account to keep your program</label>
        <input
          id="reveal-email"
          type="email"
          value={p.email}
          onChange={(e) => { p.onEmail(e.target.value); setEmailNote(null); }}
          placeholder="Email"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          aria-invalid={!!emailNote}
          aria-describedby={emailNote ? 'reveal-email-note' : undefined}
          className={`w-full bg-background border rounded-xl px-3 py-3 text-white text-base placeholder:text-text-tertiary focus:outline-none focus:border-accent/50 ${emailNote ? 'border-red-400/60' : 'border-white/10'}`}
        />
        {emailNote && <p id="reveal-email-note" className="text-xs text-red-400 mt-1.5" role="alert">{emailNote}</p>}
        <label htmlFor="reveal-password" className="sr-only">Password</label>
        <div className="h-2" />
        <div className="relative">
          <input
            id="reveal-password"
            type={showPw ? 'text' : 'password'}
            value={password}
            onChange={(e) => { setPassword(e.target.value); setPwNote(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter') start(); }}
            placeholder="Password (8+ characters)"
            autoComplete="new-password"
            aria-invalid={!!pwNote}
            aria-describedby={pwNote ? 'reveal-password-note' : undefined}
            className={`w-full bg-background border rounded-xl pl-3 pr-12 py-3 text-white text-base placeholder:text-text-tertiary focus:outline-none focus:border-accent/50 ${pwNote ? 'border-red-400/60' : 'border-white/10'}`}
          />
          <button type="button" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-0 px-3 flex items-center text-text-tertiary hover:text-white">
            {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        {pwNote && <p id="reveal-password-note" className="text-xs text-red-400 mt-1.5" role="alert">{pwNote}</p>}
        <label className="flex items-start gap-2.5 mt-3 cursor-pointer">
          <input id="reveal-marketing-opt-in" type="checkbox" checked={p.optIn} onChange={(e) => p.onOptIn(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[var(--accent)] flex-shrink-0" />
          <span className="text-[11px] text-text-tertiary leading-relaxed">Email me about my program and training tips. One-click unsubscribe on every one.</span>
        </label>
      </div>
      )}
      <button
        type="button"
        onClick={start}
        disabled={p.busy || waitingForStore}
        className="w-full min-h-[56px] px-4 rounded-2xl bg-gradient-accent text-black text-base font-black flex items-center justify-center gap-2 shadow-glow-sm hover:brightness-110 active:scale-[0.99] transition disabled:opacity-60"
      >
        {waitingForStore ? <><Loader2 className="w-4 h-4 animate-spin" /> Loading plans…</>
          : p.busy ? <><Loader2 className="w-4 h-4 animate-spin" /> Setting up your program…</>
          : <>{offer.kind === 'none' ? 'Create account & start' : offer.button} <ChevronRight className="w-4 h-4 flex-shrink-0" /></>}
      </button>
      {/* What pressing the button agrees to, said once, directly under it. */}
      <p className="text-[11px] text-text-tertiary leading-relaxed text-center">
        By continuing you confirm you are 13 or over (under 18: with a parent or guardian&apos;s permission), fit to exercise or have checked with a doctor, and agree to the{' '}
        <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-accent underline">Terms</a> and{' '}
        <a href="/privacy" target="_blank" rel="noopener noreferrer" className="text-accent underline">Privacy Policy</a>.
      </p>
      {offer.line && <p className="wf-readout text-[10px] font-bold text-text-tertiary text-center">{offer.line}</p>}
      {/* Only once the account exists and the payment was not completed: a plain way into the app. */}
      {p.accountCreated && p.onSkip && (
        <button type="button" onClick={p.onSkip} disabled={p.busy} className="w-full min-h-[44px] text-sm font-semibold text-text-secondary">Not now</button>
      )}
      {/* No second option here on purpose: the offer screen has one action.
          (It used to link to the free week-one plan by email; the owner removed
          it so nothing pulls attention away from starting.) */}
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-lg px-4 pt-1 pb-32 wf-rise">
      {/* Headline: the person, then the verdict. */}
      <p className="wf-readout text-[10px] font-bold text-accent text-center flex items-center justify-center gap-1.5">
        <Sparkles className="w-3 h-3" /> Matched to how you train
      </p>
      <h1 className="text-[28px] sm:text-4xl font-black text-white tracking-tight leading-[1.08] text-center mt-3 text-balance">
        {showing && p.match
          ? <>{first ? `${first}, you're ` : "You're "}{/^[aeiou]/i.test(athleteOf(p.match.name)) ? 'an' : 'a'} <span className="wf-lit">{athleteOf(p.match.name)}</span> athlete.</>
          : <>{first ? `${first}, you're a ` : "You're a "}<span className="wf-lit">{label}</span> athlete.</>}
      </h1>

      {/* The match card. */}
      <div className="relative overflow-hidden rounded-2xl border border-accent/40 bg-surface mt-6 p-5">
        <div aria-hidden className="wf-ember pointer-events-none absolute inset-0" />
        <div aria-hidden className="wf-dots pointer-events-none absolute inset-0 opacity-60" />
        <div className="relative">
          {p.matchState === 'loading' && (
            <div className="flex items-center gap-3 py-2">
              <Loader2 className="w-4 h-4 text-accent animate-spin" />
              <p className="text-sm text-text-secondary">Matching you to a program…</p>
            </div>
          )}
          {p.matchState === 'failed' && (
            <p className="text-sm text-text-secondary leading-relaxed">
              We will match your program the moment your account is created. Everything you answered is kept.
            </p>
          )}
          {showing && p.match && (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="wf-readout text-[10px] font-bold text-accent">{p.options[0] && p.match.id !== p.options[0].id ? 'Your pick' : 'Your match'}</p>
                  <p className="text-2xl font-black text-white leading-tight mt-1">{p.match.name}</p>
                </div>
                <span className="text-[10px] font-bold uppercase tracking-wide text-text-secondary border border-white/15 rounded-lg px-2 py-1 flex-shrink-0">
                  {p.experience ?? 'matched'}
                </span>
              </div>
              {p.match.marketing?.hook && <p className="text-[14px] text-text-secondary leading-relaxed mt-3">{p.match.marketing.hook}</p>}
              <div className="mt-4">{cta}</div>
              {reasons.length > 0 && (
                <div className="mt-5 pt-4 border-t border-white/10">
                  <p className="wf-readout text-[10px] font-bold text-accent">Why this one fits you</p>
                  <ul className="mt-3 space-y-3">
                    {reasons.map((r) => (
                      <li key={r} className="flex items-start gap-2.5 text-[14px] text-text-secondary leading-relaxed">
                        <span className="w-5 h-5 rounded-full border border-accent/50 text-accent flex items-center justify-center flex-shrink-0 mt-0.5"><Check className="w-3 h-3" /></span>
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {p.timeline && p.timeline.weeksToGoal > 0 && (
                <p className="text-[13px] text-text-secondary leading-relaxed mt-4 pt-4 border-t border-white/10">
                  On this program you reach your goal weight in about <span className="text-white font-bold">{p.timeline.monthsToGoal} month{p.timeline.monthsToGoal !== 1 ? 's' : ''}</span>, at a pace that keeps the muscle.
                </p>
              )}
              {p.options.length > 1 && (
                <div className="mt-4 pt-4 border-t border-white/10">
                  <p className="wf-readout text-[10px] font-bold text-text-tertiary">Also fits you</p>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {p.options.filter((o) => o.id !== p.match!.id).map((o) => (
                      <button key={o.id} type="button" onClick={() => p.onPick(o)} className="min-h-[40px] px-3 rounded-xl border border-white/10 bg-background text-[13px] font-semibold text-text-secondary hover:border-accent/40 hover:text-white transition-colors">
                        {o.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
          {!showing && p.matchState !== 'loading' && <div className="mt-4">{cta}</div>}
        </div>
      </div>

      {p.error && (
        <div className="mt-3 text-sm text-red-400 text-center bg-red-400/10 border border-red-400/20 rounded-xl p-3">
          <p>{p.error}</p>
          {p.errorCode === 'auth/email-already-in-use' && (
            <div className="flex items-center justify-center gap-4 mt-2.5">
              <Link href="/login" className="font-bold text-accent hover:underline">Sign in</Link>
              <span className="text-red-400/40">·</span>
              <Link href="/forgot-password" className="font-bold text-accent hover:underline">Reset password</Link>
            </div>
          )}
        </div>
      )}

      {/* The offer, only when there is one. */}
      {loaded && offer.kind !== 'none' && (
        <>
          <div className="grid grid-cols-3 gap-2 mt-6">
            {offer.boxes.map((b) => (
              <div key={b.title} className="rounded-xl border border-white/10 bg-black/25 p-3">
                <p className="wf-readout text-[9px] font-bold text-accent">{b.title}</p>
                <p className="text-[11px] text-text-secondary leading-snug mt-1.5">{b.body}</p>
              </div>
            ))}
          </div>

          <div className="mt-6">
            <p className="wf-readout text-[10px] font-bold text-accent">What you get</p>
            <ul className="mt-3 space-y-3">
              {copy.offerStack.map((s) => (
                <li key={s.title} className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-full border border-accent/50 text-accent flex items-center justify-center flex-shrink-0 mt-0.5"><Check className="w-3.5 h-3.5" /></span>
                  <div>
                    <p className="text-sm font-bold text-white leading-tight">{s.title}</p>
                    {s.body && <p className="text-[13px] text-text-secondary leading-relaxed mt-0.5">{s.body}</p>}
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {offer.kind === 'paid-trial' && (
            <div className="rounded-2xl border border-white/10 bg-black/25 p-4 mt-6">
              <p className="text-sm font-bold text-white flex items-center gap-2"><Lock className="w-4 h-4 text-accent" /> Why {money((cfg?.trialPriceCents ?? 100) / 100)}?</p>
              <p className="text-[13px] text-text-secondary leading-relaxed mt-2">{copy.whyPrice}</p>
            </div>
          )}

          <div className="mt-6 space-y-2">
            <button
              type="button"
              onClick={start}
              disabled={p.busy || waitingForStore}
              className="w-full min-h-[56px] rounded-2xl bg-gradient-accent text-black text-base font-black flex items-center justify-center gap-2 shadow-glow-sm hover:brightness-110 active:scale-[0.99] transition disabled:opacity-60"
            >
              {offer.button} <ChevronRight className="w-4 h-4" />
            </button>
            {offer.line && <p className="wf-readout text-[10px] font-bold text-text-tertiary text-center">{offer.line}</p>}
          </div>
        </>
      )}

      <p className="text-[11px] text-text-tertiary leading-relaxed text-center mt-8">
        Some programs are inspired by military training. Not affiliated with any armed force or government.
      </p>
    </div>
  );
}
