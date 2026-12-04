'use client';

import { useEffect, useState } from 'react';
import { ChevronRight, Loader2 } from 'lucide-react';
import { loadPackages, buyPackage, storeName, type StorePackage } from '@/lib/native/purchases';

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

  useEffect(() => {
    let alive = true;
    loadPackages(uid).then((all) => {
      if (!alive || all.length === 0) return;
      const ordered = [...all].sort((a, b) => (a.period === 'year' ? 0 : 1) - (b.period === 'year' ? 0 : 1));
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

  return (
    <div className="relative isolate min-h-screen bg-background flex items-center">
      <div className="mx-auto w-full max-w-md px-4 py-10 wf-rise">
        <p className="wf-readout text-[10px] font-bold text-accent text-center">Before you go in</p>
        <h1 className="text-[26px] font-black text-white tracking-tight leading-tight text-center mt-2 text-balance">
          {programName ? `${programName} is ready.` : 'Your program is ready.'}
        </h1>
        <p className="text-sm text-text-secondary text-center mt-2">
          {chosen.trial ? 'Nothing to pay today. Cancel any time before the trial ends.' : 'Training starts the moment you subscribe. Cancel any time.'}
        </p>

        <div className="mt-6 space-y-2" role="radiogroup" aria-label="Plan">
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
                    <span className="text-sm font-black text-white">{p.period === 'year' ? 'Yearly' : p.period === 'month' ? 'Monthly' : p.title}</span>
                    {saved > 0 && p.currency && <span className="px-2 py-0.5 rounded-full bg-accent text-black text-[10px] font-bold">Save {new Intl.NumberFormat(undefined, { style: 'currency', currency: p.currency, maximumFractionDigits: 0 }).format(saved)}</span>}
                  </span>
                  {p.trial && <span className="block text-[12px] text-text-secondary mt-1">{days(p) > 0 ? `${days(p)} days free first` : 'Free trial first'}</span>}
                </span>
                <span className="text-right flex-shrink-0">
                  <span className="block text-lg font-black text-white tabular-nums leading-none">{p.price}</span>
                  <span className="block text-[11px] text-text-tertiary mt-1">{p.period === 'year' ? 'per year' : p.period === 'month' ? 'per month' : ''}</span>
                </span>
              </button>
            );
          })}
        </div>

        <button type="button" onClick={buy} disabled={busy}
          className="mt-5 w-full min-h-[56px] px-4 rounded-2xl bg-gradient-accent text-black text-base font-black flex items-center justify-center gap-2 shadow-glow-sm disabled:opacity-60">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <>{button} <ChevronRight className="w-4 h-4 flex-shrink-0" /></>}
        </button>
        {msg && <p className="text-sm text-red-400 text-center mt-3" role="alert">{msg}</p>}
        <p className="text-[11px] text-text-tertiary text-center mt-3">Paid through {storeName()}. Renews until cancelled.</p>
        <button type="button" onClick={onDone} disabled={busy} className="mt-4 w-full min-h-[44px] text-sm font-semibold text-text-secondary">Not now</button>
      </div>
    </div>
  );
}
