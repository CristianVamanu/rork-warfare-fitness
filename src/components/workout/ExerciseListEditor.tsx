'use client';

import { useState } from 'react';
import { Plus, Trash2, ArrowUp, ArrowDown } from 'lucide-react';
import { blankExercise, MAX_EXERCISES_PER_DAY, repsText, type CustomExercise } from '@/lib/customProgram';

const cell = 'w-full rounded-lg bg-surface-elevated border border-white/10 px-2 py-2 text-sm text-white text-center';

/** Editable list of exercises (name, sets, reps, rest). Used by the free workout and the program builder. */
export function ExerciseListEditor({ value, onChange, listId }: { value: CustomExercise[]; onChange: (v: CustomExercise[]) => void; listId: string }) {
  const set = (i: number, patch: Partial<CustomExercise>) => onChange(value.map((e, k) => (k === i ? { ...e, ...patch } : e)));
  const move = (i: number, d: number) => { const n = [...value]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); onChange(n); };
  const num = (s: string) => Number(s.replace(/\D/g, '')) || 0;
  return (
    <div className="space-y-2.5">
      {value.map((e, i) => (
        <div key={i} className="rounded-xl border border-white/10 p-2.5">
          <div className="flex items-center gap-1.5">
            <input list={listId} value={e.name} onChange={(ev) => set(i, { name: ev.target.value })} placeholder="Exercise name" maxLength={60} aria-label={`Exercise ${i + 1} name`}
              className="flex-1 min-w-0 rounded-lg bg-surface-elevated border border-white/10 px-3 py-2.5 text-sm text-white placeholder:text-text-tertiary" />
            <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up" className="p-2 text-text-tertiary disabled:opacity-30"><ArrowUp className="w-4 h-4" /></button>
            <button type="button" onClick={() => move(i, 1)} disabled={i === value.length - 1} aria-label="Move down" className="p-2 text-text-tertiary disabled:opacity-30"><ArrowDown className="w-4 h-4" /></button>
            <button type="button" onClick={() => onChange(value.filter((_, k) => k !== i))} aria-label={`Remove ${e.name || 'exercise'}`} className="p-2 text-text-tertiary"><Trash2 className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-3 gap-2 mt-2">
            <label className="text-[10px] text-text-tertiary text-center">Sets<input inputMode="numeric" className={cell} value={e.sets || ''} onChange={(ev) => set(i, { sets: Math.min(10, num(ev.target.value)) })} /></label>
            <label className="text-[10px] text-text-tertiary text-center">Reps<RepsInput className={cell} value={e} onChange={(r) => set(i, r)} /></label>
            <label className="text-[10px] text-text-tertiary text-center">Rest (sec)<input inputMode="numeric" className={cell} value={e.restSeconds || ''} onChange={(ev) => set(i, { restSeconds: Math.min(600, num(ev.target.value)) })} /></label>
          </div>
        </div>
      ))}
      {value.length < MAX_EXERCISES_PER_DAY && (
        <button type="button" onClick={() => onChange([...value, blankExercise()])} className="w-full py-2.5 rounded-xl border border-dashed border-white/20 text-sm font-bold text-white flex items-center justify-center gap-1.5"><Plus className="w-4 h-4" /> Add exercise</button>
      )}
    </div>
  );
}

/**
 * Reps as typed: "10" or a range "8-10". Kept as text while typing so the
 * dash can be entered; read into numbers on every change.
 */
function RepsInput({ value, onChange, className }: { value: CustomExercise; onChange: (r: { reps: number; repsMax?: number }) => void; className: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (value.reps ? repsText(value).replace('–', '-') : '');
  return (
    <input
      inputMode="text" className={className} value={shown} placeholder="8-10" aria-label="Reps, or a range like 8-10"
      onFocus={() => setDraft(shown)} onBlur={() => setDraft(null)}
      onChange={(ev) => {
        const t = ev.target.value.replace(/[^\d\-–]/g, '').replace('–', '-').slice(0, 7);
        setDraft(t);
        const [a, b] = t.split('-');
        const lo = Math.min(100, Number(a) || 0), hi = Math.min(100, Number(b) || 0);
        onChange({ reps: lo, repsMax: hi > lo ? hi : undefined });
      }}
    />
  );
}

/** Suggestions for exercise names: the video library plus the ranked lifts. */
export function ExerciseNameList({ id, names }: { id: string; names: string[] }) {
  return <datalist id={id}>{names.map((n) => <option key={n} value={n} />)}</datalist>;
}
