'use client';

import { useEffect, useState } from 'react';
import { ChevronRight, Loader2 } from 'lucide-react';
import { loadPackages, buyPackage, storeName, type StorePackage } from '@/lib/native/purchases';
import { getMembershipPlans } from '@/lib/firestore';
import type { MembershipPlan } from '@/types';

/**
 * Shown once, when the App Store / Google Play sheet was closed without
 * buying at the end of sign-up. The account and program already exist; this
 * is the same offer again with the yearly plan chosen, and a plain way past
 * it. Whatever happens here, `onDone` leads to the completion screen.
 */
export function SecondChanceOffer({ uid, first, programName, onDone }: { uid: string; first: StorePackage; programName: string | null; onDone: () => void }) {
  const [pkgs, setPkgs] = useState<StorePackage[]>([first]);
  const [pick, setPick] = useState<string>(first.id);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // The same plan names as the offer screen (Vanguard = monthly, Hero = yearly).
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  useEffect(() => {
    let alive = true;
    getMembershipPlans().then((all) => { if (alive) setPlans(all.filter((x) => x.active)); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    loadPackages(uid).then((all) => {
      if (!alive || all.length === 0) return;
      const ordered = [...all].sort((a, b) => (a.period === 'month' ? 0 : 1) - (b.period === 'month' ? 0 : 1));
      setPkgs(ordered);
      setPick((ordered.find((x) => x.period === 'year') ?? ordered[0]).id);
    }).catch(() => { /* the plan they first chose is still offered */ });
    return () => { alive = false; };
  }, [uid]);

  const chosen = pkgs.find((x) => x.id === pick) ?? pkgs[0];
  const month = pkgs.find((x) => x.period === 'month');
  const per = (p: StorePackage) => (p.period === 'year' ? '/year' : p.period === 'month' ? '/month' : '');
  const days = (p: StorePackage) => Number(/^(\d+)-day$/.exec(p.trial ?? '')?.[1] ?? 0);
  const button = chosen.trial ? (days(chosen) > 0 ? `${days(chosen)} days free, then ${chosen.price}${per(chosen)}` : `Free trial, then ${chosen.price}${per(chosen)}`) : `Subscribe · ${chosen.price}${per(chosen)}`;

  async function buy() {
    if (busy) return;
    setBusy(true); setMsg(null);
    try {
      if (await buyPackage(uid, chosen)) { onDone(); return; }
    } catch { setMsg('The purchase did not go through and you have not been charged.'); }
    setBusy(false);
  }

  const planName = (p: StorePackage) => (p.period === 'year'
    ? (plans.find((x) => x.price12mo && !x.priceMonthly) ?? plans.find((x) => x.price12mo))?.name
    : p.period === 'month' ? plans.find((x) => x.priceMonthly)?.name : undefined)
    ?? (p.period === 'year' ? 'Yearly' : p.period === 'month' ? 'Monthly' : p.title);
  const money = (n: number, currency: string) => new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);
  const trialDays = days(chosen);

  // The same card, plan rows and wording as the offer screen (RevealOffer),
  // so the second look reads as the same offer and not a different page.
  return (
    <div className="relative isolate min-h-screen bg-background overflow-x-hidden">
      <div aria-hidden className="wf-field" />
      <div className="mx-auto w-full max-w-lg px-4 pt-10 pb-24 wf-rise">
        <p className="wf-readout text-[10px] font-bold text-accent text-center">Before you go in</p>
        <h1 className="text-[28px] sm:text-4xl font-black text-white tracking-tight leading-[1.08] text-center mt-3 text-balance">
          {programName ? <><span className="wf-lit">{programName}</span> is ready.</> : 'Your program is ready.'}
        </h1>

        <div className="relative overflow-hidden rounded-2xl border border-accent/40 bg-surface mt-6 p-5">
          <div aria-hidden className="wf-ember pointer-events-none absolute inset-0" />
          <div aria-hidden className="wf-dots pointer-events-none absolute inset-0 opacity-60" />
          <div className="relative space-y-3">
            <p className="wf-readout text-[10px] font-bold text-accent">
              {chosen.trial ? (trialDays > 0 ? `After your ${trialDays} free days` : 'After your free trial') : 'Choose your plan'}
            </p>
            <div className="space-y-2" role="radiogroup" aria-label="Plan">
              {pkgs.map((p) => {
                const on = p.id === chosen.id;
                const saved = p.period === 'year' && month?.amount && p.amount ? Math.round(month.amount * 12 - p.amount) : 0;
                return (
                  <button key={p.id} type="button" role="radio" aria-checked={on} onClick={() => setPick(p.id)} disabled={busy}
                    className={`w-full text-left rounded-2xl border p-4 flex items-center gap-3 transition ${on ? 'border-accent bg-accent/[0.08]' : 'border-white/10 bg-surface'}`}>
                    <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${on ? 'border-accent' : 'border-white/25'}`}>
                      {on && <span className="w-2.5 h-2.5 rounded-full bg-accent" />}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-black text-white">{planName(p)}</span>
                        {(p.period === 'year' || p.period === 'month') && (
                          <span className="px-2 py-0.5 rounded-full border border-white/15 text-[10px] font-bold text-text-secondary uppercase tracking-wide">{p.period === 'year' ? 'Yearly' : 'Monthly'}</span>
                        )}
                        {saved > 0 && p.currency && <span className="px-2 py-0.5 rounded-full bg-accent text-black text-[10px] font-bold">Save {money(saved, p.currency)}</span>}
                      </span>
                      <span className="block text-[12px] text-text-secondary mt-1">
                        {p.period === 'year' && p.amount && p.currency
                          ? `One payment of ${p.price} a year. Works out at ${money(Math.round((p.amount / 12) * 100) / 100, p.currency)} a month.`
                          : p.period === 'month' ? 'Pay month by month. Cancel anytime.' : 'Cancel anytime.'}
                      </span>
                    </span>
                    <span className="text-right flex-shrink-0">
                      <span className="block text-lg font-black text-white tabular-nums leading-none">{p.price}</span>
                      <span className="block text-[11px] text-text-tertiary mt-1">{p.period === 'year' ? 'per year' : p.period === 'month' ? 'per month' : ''}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="text-[12px] text-text-secondary text-center">
              {chosen.trial
                ? <><b className="text-white">Nothing to pay today.</b> {chosen.price} {chosen.period === 'year' ? 'a year' : 'a month'} starts after your free trial unless you cancel. {storeName() === 'Google Play' ? 'Google Play' : 'Apple'} asks you to confirm first.</>
                : <>Paid through {storeName()}. Cancel anytime in your subscriptions.</>}
            </p>
            <button type="button" onClick={buy} disabled={busy}
              className="w-full min-h-[56px] px-4 rounded-2xl bg-gradient-accent text-black text-base font-black flex items-center justify-center gap-2 shadow-glow-sm hover:brightness-110 active:scale-[0.99] transition disabled:opacity-60">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <>{button} <ChevronRight className="w-4 h-4 flex-shrink-0" /></>}
            </button>
            {msg && <p className="text-sm text-red-400 text-center" role="alert">{msg}</p>}
            <p className="wf-readout text-[10px] font-bold text-text-tertiary text-center">
              {chosen.trial ? `Free for ${trialDays > 0 ? `${trialDays} days` : 'your trial'} · then ${chosen.price}${per(chosen)} · cancel anytime` : `${chosen.price}${per(chosen)} · cancel anytime`}
            </p>
          </div>
        </div>

        <button type="button" onClick={onDone} disabled={busy} className="mt-5 w-full min-h-[44px] text-sm font-semibold text-text-secondary">Not now</button>
      </div>
    </div>
  );
}
