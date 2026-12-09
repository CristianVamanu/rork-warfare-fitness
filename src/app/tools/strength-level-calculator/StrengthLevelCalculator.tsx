'use client';

import { useMemo, useState } from 'react';
import { DEFAULT_STRENGTH_CONFIG as CFG, LBS_PER_KG, loadForScore, scoreSet, toKg } from '@/lib/strength/engine';
import { roundLoad } from '@/lib/publicTools';
import { CARD, Cta, FIELD, Label, NumField, Segmented, num } from '../ui';

const EXERCISES = Object.values(CFG.exercises).filter((e) => e.enabled);

export function StrengthLevelCalculator() {
  const [unit, setUnit] = useState<'kg' | 'lbs'>('kg');
  const [sex, setSex] = useState<'male' | 'female'>('male');
  const [bw, setBw] = useState('');
  const [exId, setExId] = useState(EXERCISES[0].id);
  const [weight, setWeight] = useState('');
  const [reps, setReps] = useState('');

  const model = CFG.exercises[exId];
  const u = unit === 'kg' ? 'kg' : 'lb';
  const needsBw = model.metric !== 'reps';
  const needsWeight = model.metric === 'load';
  const bwKg = toKg(num(bw), unit);

  const res = useMemo(() => {
    const r = scoreSet(model, sex, needsBw ? bwKg : undefined, { weightKg: toKg(num(weight) || 0, unit), reps: num(reps) }, CFG);
    return r.ok ? r : null;
  }, [model, sex, needsBw, bwKg, weight, reps, unit]);

  const show = (kg: number) => roundLoad(unit === 'kg' ? kg : kg * LBS_PER_KG, unit);
  /** The estimated max this rank takes, in the words that fit the lift. */
  const need = (score: number): string => {
    const v = loadForScore(model, sex, bwKg, score, CFG);
    if (v === null) return '—';
    if (model.metric === 'reps') return v <= 1 ? '1 rep' : `${v} reps`;
    if (model.metric === 'load') return show(v) <= 0 ? 'Any weight' : `${show(v)} ${u}`;
    const added = show(v);
    return added <= 0 ? 'Bodyweight' : `+${added} ${u}`;
  };

  const rank = res ? CFG.ranks[res.rank] : null;
  const next = res ? CFG.ranks[res.rank + 1] : null;
  const started = bw !== '' || weight !== '' || reps !== '';

  return (
    <div className="space-y-4">
      <div className={`${CARD} space-y-4`}>
        <div className="grid grid-cols-2 gap-3">
          <Segmented label="Units" value={unit} onChange={setUnit} options={[{ value: 'kg', label: 'kg' }, { value: 'lbs', label: 'lb' }]} />
          <Segmented label="Sex" value={sex} onChange={setSex} options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="sl-ex">Lift</Label>
            <select id="sl-ex" value={exId} onChange={(e) => setExId(e.target.value)} className={`${FIELD} appearance-none`}>
              {EXERCISES.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </div>
          <NumField id="sl-bw" label="Bodyweight" value={bw} onChange={setBw} placeholder={unit === 'kg' ? '80' : '176'} suffix={u} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          {model.metric !== 'reps' && (
            <NumField id="sl-w" label={needsWeight ? 'Weight lifted' : 'Added weight (0 if none)'} value={weight} onChange={setWeight}
              placeholder={needsWeight ? (unit === 'kg' ? '100' : '225') : '0'} suffix={u} />
          )}
          <NumField id="sl-r" label="Reps" value={reps} onChange={setReps} placeholder={model.metric === 'reps' ? '30' : '5'} />
        </div>
      </div>

      <div className={CARD} aria-live="polite">
        {!res || !rank ? (
          <p className="text-sm text-text-secondary">
            {started
              ? `Enter ${needsBw ? 'your bodyweight, ' : ''}${needsWeight ? 'the weight lifted ' : ''}${needsBw ? 'and ' : ''}your reps to see your rank.`
              : 'Your score and rank appear here.'}
          </p>
        ) : (
          <>
            <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-text-tertiary">{model.name} · strength score</p>
            <div className="flex items-end gap-4 mt-1 flex-wrap">
              <p className="text-6xl font-black text-white tracking-tight tabular-nums leading-none">{res.score}</p>
              <p className="text-2xl font-black uppercase tracking-tight leading-none pb-1" style={{ color: rank.color }}>{rank.name}</p>
            </div>
            <div className="mt-4 h-2 rounded-full bg-white/8 overflow-hidden" role="img" aria-label={`Score ${res.score} out of 1000`}>
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, res.score / 10)}%`, background: rank.color }} />
            </div>
            <p className="text-sm text-text-secondary mt-3 leading-relaxed">{rank.desc}</p>
            {res.implausible ? (
              <p className="text-xs text-text-secondary mt-3 leading-relaxed">
                That is far past the top of the scale. Double-check the weight, reps and units.
              </p>
            ) : next && needsBw ? (
              <p className="text-sm text-white font-semibold mt-3">
                {res.toNext} points to {next.name}: an estimated max of {need(next.min) === 'Bodyweight' ? 'bodyweight' : need(next.min)}.
              </p>
            ) : next ? (
              <p className="text-sm text-white font-semibold mt-3">{res.toNext} points to {next.name}: {need(next.min)}.</p>
            ) : null}

            {(!needsBw || bwKg > 0) && (
              <table className="w-full text-sm mt-6">
                <thead>
                  <tr className="text-[10px] font-bold uppercase tracking-[0.12em] text-text-tertiary">
                    <th scope="col" className="text-left pb-2 font-bold">Rank</th>
                    <th scope="col" className="text-right pb-2 font-bold">Score</th>
                    <th scope="col" className="text-right pb-2 font-bold">
                      {model.metric === 'reps' ? 'Reps needed' : `Est. max needed${bw ? ` at ${bw} ${u}` : ''}`}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {CFG.ranks.map((r, i) => (
                    <tr key={r.key} className={`border-t border-white/8 ${i === res.rank ? 'bg-white/[0.05]' : ''}`}>
                      <td className="py-2 pl-2 font-bold" style={{ color: r.color }}>{r.name}{i === res.rank ? ' · you' : ''}</td>
                      <td className="py-2 text-right text-text-secondary tabular-nums">{r.min}</td>
                      <td className="py-2 pr-2 text-right font-bold text-white tabular-nums">{need(r.min)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="text-[11px] text-text-tertiary mt-4 leading-relaxed">
              Provisional standards set by Warfare Fitness, not population percentiles.
            </p>
            <Cta>Rank every lift in the app</Cta>
          </>
        )}
      </div>
    </div>
  );
}
