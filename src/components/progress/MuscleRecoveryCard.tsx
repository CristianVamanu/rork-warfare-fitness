'use client';

/**
 * Muscle recovery and weekly volume, shown under the body scan (which is
 * coloured with the same states): the muscles that are ready to train and the
 * sets each muscle has had in the last seven days. All of it comes from the
 * member's own logged workouts (lib/muscleRecovery); the recovery figure is an
 * estimate and the card says so.
 */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Hud } from '@/components/progress/Hud';
import { readyToTrain, type Muscle, type MuscleState } from '@/lib/muscleRecovery';

const FATIGUED = '#ff4d2e', RECOVERING = '#f5a623', FRESH = '#34c98a';
export const recoveryTone = (r: number) => (r < 40 ? FATIGUED : r < 85 ? RECOVERING : FRESH);
/** The body scan's colour for each muscle group, matching the "Classic Performance" muscle map. */
export const MUSCLE_COLOR: Record<Muscle, string> = {
  chest: '#f5a01e', shoulders: '#f07818', traps: '#e8601a', back: '#f08a1e',
  biceps: '#2b7bf0', triceps: '#2b7bf0', forearms: '#2b7bf0', core: '#2f8af5',
  quads: '#e0301e', hamstrings: '#e0301e', glutes: '#e0301e', calves: '#8e4be0',
};
/** A smooth scale for the body scan: deep red when just trained, through orange and yellow, to green when recovered. */
export const recoveryColor = (r: number) => {
  const stops: [number, number[]][] = [[0, [255, 38, 38]], [35, [255, 106, 20]], [65, [255, 200, 30]], [85, [140, 226, 60]], [100, [30, 224, 130]]];
  const x = Math.max(0, Math.min(100, r)); let i = 1; while (i < stops.length - 1 && x > stops[i][0]) i++;
  const [a0, c0] = stops[i - 1], [a1, c1] = stops[i]; const t = (x - a0) / (a1 - a0);
  return '#' + c0.map((v, k) => Math.round(v + (c1[k] - v) * t).toString(16).padStart(2, '0')).join('');
};
const word = (r: number) => (r < 40 ? 'Fatigued' : r < 85 ? 'Recovering' : 'Fresh');

const span = (h: number) => (h < 24 ? `${h} h` : `${Math.round(h / 24)} day${Math.round(h / 24) === 1 ? '' : 's'}`);
const ago = (h: number | null) => (h === null ? 'Not this week' : h < 1 ? 'Just now' : `${span(h)} ago`);

export function MuscleRecoveryCard({ states }: { states: MuscleState[] }) {
  const [open, setOpen] = useState<Muscle | null>(null);
  const ready = useMemo(() => readyToTrain(states, 3), [states]);
  const trained = states.some((s) => s.lastTrainedHours !== null);
  const rows = [...states].sort((a, b) => a.recovery - b.recovery || b.weeklySets - a.weeklySets);
  const maxSets = Math.max(12, ...states.map((s) => s.weeklySets));

  return (
    <Hud className="p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[.18em] font-bold text-accent">Muscle recovery</p>
          <p className="text-lg font-black text-white leading-tight mt-0.5">{trained ? 'What to train next' : 'Everything is fresh'}</p>
        </div>
        <div className="flex items-center gap-2.5 text-[10px] text-text-secondary shrink-0 pt-1">
          {[[FRESH, 'Fresh'], [RECOVERING, 'Recovering'], [FATIGUED, 'Fatigued']].map(([c, l]) => (
            <span key={l} className="flex items-center gap-1"><span className="w-2 h-2 rounded-full" style={{ background: c }} />{l}</span>))}
        </div>
      </div>

      {/* Ready to train */}
      <div className="mt-4 rounded-xl border border-white/10 p-3">
        <p className="text-[10px] uppercase tracking-wider text-text-tertiary">Ready to train</p>
        <div className="flex flex-wrap gap-2 mt-2">
          {ready.length ? ready.map((s) => (
            <span key={s.muscle} className="px-3 py-1.5 rounded-full text-sm font-bold text-white border" style={{ borderColor: FRESH, background: 'rgb(52 201 138 / .12)' }}>{s.label}</span>
          )) : <span className="text-sm text-text-secondary">Everything is still recovering. A rest day or light cardio fits today.</span>}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5">
          <Link href="/training" className="inline-flex items-center gap-1.5 text-sm font-bold text-accent">Go to training <ArrowRight className="w-4 h-4" /></Link>
          {ready.length > 0 && <Link href={`/training/build?focus=${ready.map((r) => r.muscle).join(',')}`} className="inline-flex items-center gap-1.5 text-sm font-bold text-accent">Build a workout for these <ArrowRight className="w-4 h-4" /></Link>}
        </div>
      </div>

      {/* Sets per muscle, last 7 days */}
      <p className="text-[10px] uppercase tracking-wider text-text-tertiary mt-4">Sets in the last 7 days · tap a muscle for details</p>
      <ul className="mt-2 space-y-1.5">
        {rows.map((s) => (
          <li key={s.muscle}>
            <button type="button" onClick={() => setOpen(open === s.muscle ? null : s.muscle)} aria-expanded={open === s.muscle} className="w-full grid grid-cols-[84px_1fr_128px] items-center gap-2.5 text-left py-0.5">
              <span className="text-[13px] font-semibold text-white">{s.label}</span>
              <span className="h-2 rounded-full bg-white/10 overflow-hidden">
                <span className="block h-full rounded-full" style={{ width: `${Math.min(100, (s.weeklySets / maxSets) * 100)}%`, background: recoveryTone(s.recovery) }} />
              </span>
              <span className="text-[12px] tabular-nums text-text-secondary text-right whitespace-nowrap">
                <span className="text-white font-bold">{s.weeklySets}</span> sets · <span style={{ color: recoveryTone(s.recovery) }}>{word(s.recovery)}</span>
              </span>
            </button>
            {open === s.muscle && (
              <div className="grid grid-cols-3 gap-2 mt-1.5 mb-2">
                {[['Recovered', `${s.recovery}%`], ['Last trained', ago(s.lastTrainedHours)], ['Fresh again', s.freshInHours === 0 ? 'Now' : `in about ${span(s.freshInHours)}`]].map(([k, v]) => (
                  <div key={k} className="rounded-lg border border-white/10 px-2 py-1.5">
                    <p className="text-[9px] uppercase tracking-wider text-text-tertiary">{k}</p>
                    <p className="text-[13px] font-bold text-white leading-tight mt-0.5">{v}</p>
                  </div>))}
              </div>)}
          </li>))}
      </ul>
      <p className="text-[11px] text-text-tertiary mt-3 leading-snug">
        Recovery is an estimate from the sets you logged in the last few days, not a measurement. A set counts fully for the main muscle and as half for the ones helping.
        {!trained && ' Log a workout and this will update.'}
      </p>
    </Hud>
  );
}
