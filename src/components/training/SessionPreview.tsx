'use client';

import { AlertTriangle } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { isEquipmentItem, equipmentLabel } from '@/lib/equipment';
import { dayNeeds, missingFor } from '@/lib/equipmentNeeds';
import type { Exercise } from '@/types';

/**
 * What the next session asks of you: the kit it needs and every exercise
 * with its sets and reps. Shared by the Training tab's active-program card
 * and the program page's Next Workout card, so the two never disagree about
 * the same session.
 *
 * Kit chips turn amber when the member's saved equipment lacks one; with no
 * equipment saved it never warns (see missingFor).
 */
/** The kit a session needs, as chips. Amber when the member's saved equipment
 *  lacks one; with no equipment saved it never warns (see missingFor). */
export function SessionKit({ exercises }: { exercises: readonly Exercise[] }) {
  const { profile } = useAuth();
  if (exercises.length === 0) return null;
  const needs = dayNeeds(exercises);
  const mine = Array.isArray(profile?.equipmentItems) ? (profile.equipmentItems as unknown[]).filter(isEquipmentItem) : [];
  const missing = missingFor(needs, mine);
  return (
    <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] uppercase tracking-wider text-text-tertiary mr-0.5">Kit</span>
        {needs.length === 0 && <span className="text-[11px] text-text-secondary">None, bodyweight session</span>}
        {needs.map((n) => (
          <span key={n} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${missing.includes(n) ? 'border-amber-400/50 text-amber-300 bg-amber-400/10' : 'border-white/10 text-text-secondary'}`}>
            {missing.includes(n) && <AlertTriangle className="w-3 h-3" />}{equipmentLabel(n)}
          </span>
        ))}
        {missing.length > 0 && <span className="text-[11px] text-amber-300/80">not in your equipment</span>}
    </div>
  );
}

export function SessionPreview({ exercises }: { exercises: readonly Exercise[] }) {
  if (exercises.length === 0) return null;
  return (
    <>
      <ol className="tr-list">
        {exercises.map((ex, i) => (
          <li key={ex.id ?? i}>
            <i aria-hidden>{String(i + 1).padStart(2, '0')}</i>
            <span>{ex.name}</span>
            <b>{ex.sets}×{ex.reps}</b>
          </li>
        ))}
      </ol>
      <div className="mt-3"><SessionKit exercises={exercises} /></div>
    </>
  );
}
