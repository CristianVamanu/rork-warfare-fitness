'use client';

/**
 * Muscle recovery and weekly volume, shown under the body scan (which is
 * coloured with the same states): the sets each muscle has had in the last seven days. All of it comes from the
 * member's own logged workouts (lib/muscleRecovery); the recovery figure is an
 * estimate and the card says so.
 */
import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Hud } from '@/components/progress/Hud';
import type { Muscle, MuscleState } from '@/lib/muscleRecovery';

const FATIGUED = '#ff4d2e', RECOVERING = '#f5a623', FRESH = '#34c98a';
export const recoveryTone = (r: number) => (r < 40 ? FATIGUED : r < 85 ? RECOVERING : FRESH);
const word = (r: number) => (r < 40 ? 'Fatigued' : r < 85 ? 'Recovering' : 'Fresh');

const span = (h: number) => (h < 24 ? `${h} h` : `${Math.round(h / 24)} day${Math.round(h / 24) === 1 ? '' : 's'}`);
const ago = (h: number | null) => (h === null ? 'Not this week' : h < 1 ? 'Just now' : `${span(h)} ago`);

export function MuscleRecoveryCard({ states }: { states: MuscleState[] }) {
  const [open, setOpen] = useState<Muscle | null>(null);
  const trained = states.some((s) => s.lastTrainedHours !== null);
  const rows = [...states].sort((a, b) => a.recovery - b.recovery || b.weeklySets - a.weeklySets);
  const maxSets = Math.max(12, ...states.map((s) => s.weeklySets));

  return (
    <Hud className="p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] uppercase tracking-[.18em] font-bold text-accent whitespace-nowrap">Muscle recovery</p>
        <div className="flex items-center gap-2.5 text-[10px] text-text-secondary shrink-0">
          {[[FRESH, 'Fresh'], [RECOVERING, 'Recovering'], [FATIGUED, 'Fatigued']].map(([c, l]) => (
            <span key={l} className="flex items-center gap-1"><span className="w-2 h-2 rounded-full" style={{ background: c }} />{l}</span>))}
        </div>
      </div>
      <p className="text-lg font-black text-white leading-tight mt-1 whitespace-nowrap">{trained ? 'Your muscle recovery' : 'Everything is fresh'}</p>

      {/* The member's plan decides what to train; this card only reports recovery, so the link just opens training. */}
      <Link href="/training" className="mt-4 flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-black text-black" style={{ background: 'var(--accent)' }}>Start a workout <ArrowRight className="w-4 h-4" /></Link>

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
      <p data-testid="recovery-disclaimer" className="text-[10px] text-text-tertiary mt-3 leading-snug">
        How this is worked out: it is an estimate from the sets you logged in the last 7 days, not a measurement of your body. Each exercise is matched to its muscles
        by name; a set counts fully for the main muscle and as half for the ones helping. About 10 sets counts as fully fatigued, and a muscle is then treated as
        recovering steadily over 48 hours (72 hours for chest, back, quads, hamstrings and glutes). These are general rules of thumb, not figures from a study, and
        they do not know your sleep, food, stress or soreness. Use it as a guide alongside how you feel; it is not medical advice.
        {!trained && ' Log a workout and this will update.'}
      </p>
    </Hud>
  );
}
