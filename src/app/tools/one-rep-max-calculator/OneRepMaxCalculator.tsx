'use client';

import { useMemo, useState } from 'react';
import { loadForReps, oneRepMax, roundLoad } from '@/lib/publicTools';
import { CARD, Cta, NumField, Segmented, num } from '../ui';

const REPS = [2, 3, 4, 5, 6, 8, 10, 12];
const PCTS = [95, 90, 85, 80, 75, 70, 65, 60];

export function OneRepMaxCalculator() {
  const [unit, setUnit] = useState<'kg' | 'lbs'>('kg');
  const [weight, setWeight] = useState('');
  const [reps, setReps] = useState('');

  const max = useMemo(() => {
    const w = num(weight), r = Math.floor(num(reps));
    if (!(w > 0 && w <= 1500) || !(r >= 1 && r <= 30)) return null;
    return { value: oneRepMax(w, r), reps: r };
  }, [weight, reps]);

  const u = unit === 'kg' ? 'kg' : 'lb';
  const fmt = (n: number) => (Math.round(n * 10) / 10).toLocaleString('en-GB');

  return (
    <div className="space-y-4">
      <div className={`${CARD} space-y-4`}>
        <Segmented label="Units" value={unit} onChange={setUnit} options={[{ value: 'kg', label: 'kg' }, { value: 'lbs', label: 'lb' }]} />
        <div className="grid grid-cols-2 gap-3">
          <NumField id="orm-w" label="Weight lifted" value={weight} onChange={setWeight} placeholder={unit === 'kg' ? '100' : '225'} suffix={u} />
          <NumField id="orm-r" label="Reps" value={reps} onChange={setReps} placeholder="5" />
        </div>
      </div>

      <div className={CARD} aria-live="polite">
        {!max ? (
          <p className="text-sm text-text-secondary">
            {weight !== '' || reps !== '' ? 'Enter a weight and between 1 and 30 reps.' : 'Your estimated max appears here.'}
          </p>
        ) : (
          <>
            <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-accent">Estimated one-rep max</p>
            <p className="mt-1 text-6xl font-black text-white tracking-tight tabular-nums">
              {fmt(max.value)}<span className="text-xl font-bold text-text-tertiary ml-2">{u}</span>
            </p>
            {max.reps > 10 && (
              <p className="text-xs text-text-secondary mt-3 leading-relaxed">
                Above 10 reps the estimate gets loose. Use a heavier set of 2 to 6 reps for a tighter number.
              </p>
            )}
            <div className="grid sm:grid-cols-2 gap-x-6 gap-y-4 mt-6">
              <Table head={['Reps', 'Weight']} rows={REPS.map((r) => [`${r} reps`, `${roundLoad(loadForReps(max.value, r), unit)} ${u}`])} />
              <Table head={['% of max', 'Weight']} rows={PCTS.map((p) => [`${p}%`, `${roundLoad(max.value * p / 100, unit)} ${u}`])} />
            </div>
            <Cta href="/tools/strength-level-calculator">See how that max ranks</Cta>
          </>
        )}
      </div>
    </div>
  );
}

function Table({ head, rows }: { head: [string, string]; rows: Array<[string, string]> }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-[10px] font-bold uppercase tracking-[0.12em] text-text-tertiary">
          <th scope="col" className="text-left pb-2 font-bold">{head[0]}</th>
          <th scope="col" className="text-right pb-2 font-bold">{head[1]}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([a, b]) => (
          <tr key={a} className="border-t border-white/8">
            <td className="py-2 text-text-secondary">{a}</td>
            <td className="py-2 text-right font-bold text-white tabular-nums">{b}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
