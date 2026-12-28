'use client';

/** What the member's own log says about the muscle they picked on the body. Every number comes from lib/muscleRecovery. */
import { X } from 'lucide-react';
import type { Muscle, MuscleState } from '@/lib/muscleRecovery';
import { ago, recoveryTone, recoveryWord, span } from '@/components/progress/MuscleRecoveryCard';

const ANATOMY: Record<Muscle, string> = {
  chest: 'Pectorals', back: 'Latissimus dorsi', shoulders: 'Deltoids', biceps: 'Biceps brachii', triceps: 'Triceps brachii', forearms: 'Wrist flexors and extensors',
  traps: 'Trapezius', core: 'Abdominals and obliques', glutes: 'Gluteals', quads: 'Quadriceps', hamstrings: 'Biceps femoris group', calves: 'Gastrocnemius and soleus',
};

export function MusclePanel({ state, image, exercises, onClose }: { state: MuscleState; image?: string; exercises: { name: string; sets: number }[]; onClose: () => void }) {
  const tone = recoveryTone(state.recovery);
  return (
    <div className="flex flex-col h-full" aria-live="polite">
      <div className="flex items-start justify-between gap-1">
        <div className="min-w-0">
          <p className="text-[21px] font-black text-white leading-tight">{state.label}</p>
          <p className="text-[11px] text-text-secondary leading-snug mt-0.5">{ANATOMY[state.muscle]}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close muscle details" className="-mr-1.5 -mt-1.5 w-9 h-9 grid place-items-center rounded-full text-text-secondary flex-shrink-0"><X className="w-4 h-4" /></button>
      </div>
      <div className="mt-2 rounded-xl overflow-hidden flex-shrink-0" style={{ aspectRatio: '1 / .62', background: 'radial-gradient(closest-side, rgb(var(--accent-rgb) / .14), transparent), var(--hc-tile-bg)', border: '1px solid var(--hc-tile-border)' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {image && <img src={image} alt={`${state.label} highlighted on the body`} className="w-full h-full object-cover" />}
      </div>
      <div className="mt-3">
        <div className="flex items-baseline justify-between"><span className="text-[11px] text-text-secondary">Recovered</span><span className="text-[19px] font-black text-white tabular-nums leading-none">{state.recovery}%</span></div>
        <div className="mt-1.5 h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--progress-track)' }}><span className="block h-full rounded-full" style={{ width: `${state.recovery}%`, background: tone }} /></div>
        <p className="text-[11px] font-semibold mt-1.5" style={{ color: tone }}>{recoveryWord(state.recovery)}{state.freshInHours > 0 && <span className="font-normal text-text-secondary">, fresh in about {span(state.freshInHours)}</span>}</p>
      </div>
      <dl className="mt-2.5 pt-2.5 text-[11px] space-y-1.5" style={{ borderTop: '1px solid var(--hc-divider)' }}>
        <div className="flex justify-between gap-2"><dt className="text-text-secondary">Sets, 7 days</dt><dd className="font-bold text-white tabular-nums">{state.weeklySets}</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-text-secondary">Last trained</dt><dd className="font-bold text-white text-right">{ago(state.lastTrainedHours)}</dd></div>
      </dl>
      {exercises.length > 0 && (
        <ul className="mt-2.5 pt-2.5 text-[11px] space-y-1.5 min-h-0 overflow-hidden" style={{ borderTop: '1px solid var(--hc-divider)' }}>
          {exercises.slice(0, 2).map((e) => <li key={e.name} className="flex justify-between gap-2"><span className="text-text-secondary truncate">{e.name}</span><span className="font-bold text-white tabular-nums flex-shrink-0">{e.sets} sets</span></li>)}
        </ul>
      )}
    </div>
  );
}
