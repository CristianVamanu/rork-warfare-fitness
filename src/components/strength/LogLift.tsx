'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, Minus } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import { completeWorkout } from '@/lib/actions';
import { newWorkoutEventId } from '@/lib/workoutOutbox';
import { scoreWorkoutRemote } from '@/lib/strength/client';
import type { WorkoutScore } from '@/lib/strength/server';
import type { ExerciseModel } from '@/lib/strength/engine';
import { StrengthResults } from './StrengthResults';

// Home's card language: dark gradient fill, amber edge glowing at the bottom.
const GLOW: React.CSSProperties = { border: '1px solid transparent', background: 'var(--hc-card-bg)', boxShadow: 'var(--hc-card-shadow)' };
const ROUND = 'w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 active:scale-90 transition-transform disabled:opacity-35';
const ROUND_STYLE: React.CSSProperties = { background: 'rgb(var(--accent-rgb) / .12)', border: '1px solid rgb(var(--accent-rgb) / .45)' };
const Label = ({ children }: { children: React.ReactNode }) => <p className="text-[10px] font-bold tracking-[0.22em] uppercase text-accent">{children}</p>;

/** A number with − and + either side; tap the number to type it. */
function Stepper({ label, value, set, step, min = 0, decimals = false, big = false, suffix }: {
  label: string; value: string; set: (v: string) => void; step: number; min?: number; decimals?: boolean; big?: boolean; suffix?: string;
}) {
  const n = Number(value) || 0;
  const bump = (d: number) => { const v = Math.max(min, Math.round((n + d) * 100) / 100); set(String(v)); };
  return (
    <div className={`rounded-[20px] ${big ? 'px-4 py-4' : 'px-3 py-3'}`} style={GLOW}>
      <div className="text-center"><Label>{label}</Label></div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <button type="button" aria-label={`Less ${label}`} onClick={() => bump(-step)} disabled={n <= min} className={ROUND} style={ROUND_STYLE}><Minus className="w-4 h-4 text-white" strokeWidth={2.6} /></button>
        <div className="flex items-baseline justify-center min-w-0">
          <input
            inputMode={decimals ? 'decimal' : 'numeric'} aria-label={label} value={value} placeholder="0"
            onChange={(e) => set(e.target.value.replace(decimals ? /[^0-9.]/g : /\D/g, ''))}
            onFocus={(e) => e.currentTarget.select()}
            className={`bg-transparent text-center font-black text-white outline-none tabular-nums w-full min-w-0 placeholder:text-white/25 ${big ? 'text-[54px] leading-none' : 'text-[30px] leading-none'}`}
            style={{ textShadow: big ? '0 0 28px rgb(var(--accent-rgb) / .45)' : undefined }}
          />
          {suffix && <span className="ml-1 text-sm font-bold text-text-secondary">{suffix}</span>}
        </div>
        <button type="button" aria-label={`More ${label}`} onClick={() => bump(step)} className={ROUND} style={ROUND_STYLE}><Plus className="w-4 h-4 text-white" strokeWidth={2.6} /></button>
      </div>
    </div>
  );
}

/**
 * Log one lift straight from the Ranks pages. It is saved as a short workout
 * (so it is in the training history and counts for the streak) and rated on
 * the server like any other set.
 */
export function LogLift({ lifts, fixed, onLogged, label = 'Log a lift' }: { lifts: ExerciseModel[]; fixed?: string; onLogged?: () => void; label?: string }) {
  const { user, profile } = useAuth();
  const unit: 'kg' | 'lbs' = profile?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const [open, setOpen] = useState(false);
  const [id, setId] = useState(fixed ?? lifts[0]?.id ?? '');
  const [weight, setWeight] = useState(''); const [reps, setReps] = useState('5'); const [sets, setSets] = useState('1');
  const [rir, setRir] = useState<number | undefined>();
  const [busy, setBusy] = useState(false);
  const [score, setScore] = useState<WorkoutScore | null>(null);
  const model = lifts.find((m) => m.id === id);

  const save = async () => {
    if (!user || !model || busy) return;
    const w = Number(weight) || 0, r = Math.floor(Number(reps)), n = Math.min(10, Math.max(1, Math.floor(Number(sets)) || 1));
    if (!(r >= 1)) { toast.error('Enter the reps you did.'); return; }
    if (model.metric === 'load' && !(w > 0)) { toast.error('Enter the weight you lifted.'); return; }
    setBusy(true);
    try {
      const eventId = newWorkoutEventId();
      const logs = [{ name: model.name, sets: Array.from({ length: n }, () => ({ weight: w, reps: r, completed: true, warmup: false, ...(rir !== undefined ? { rir } : {}) })) }];
      await completeWorkout(user.uid, logs, Math.max(2, n * 3), undefined, undefined, unit, { eventId });
      const res = await scoreWorkoutRemote(eventId, logs, unit, Date.now());
      setScore(res);
      onLogged?.();
    } catch (e) { toast.error((e as Error).message || 'Could not save the lift'); }
    finally { setBusy(false); }
  };
  const close = () => { setOpen(false); setScore(null); setWeight(''); };

  return (
    <>
      <button onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-accent text-black text-xs font-black"><Plus className="w-3.5 h-3.5" aria-hidden /> {label}</button>
      <Modal open={open} onClose={close} title={score ? 'Lift saved' : 'Log a lift'}>
        {score ? (
          <div>
            {score.results.length === 0 && score.needs.length === 0 && <p className="text-sm text-text-secondary mb-3">Saved to your training history.</p>}
            <StrengthResults score={score} />
            <Button fullWidth onClick={close}>Done</Button>
          </div>
        ) : (
          <div className="space-y-3">
            {!fixed && (
              <div>
                <Label>Lift</Label>
                {/* Chips instead of the phone's own drop-down. */}
                <div role="radiogroup" aria-label="Lift" className="mt-2 -mx-1 px-1 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
                  {lifts.map((m) => {
                    const on = m.id === id;
                    return (
                      <button key={m.id} type="button" role="radio" aria-checked={on} onClick={() => setId(m.id)}
                        className={`flex-shrink-0 px-4 h-10 rounded-full text-sm font-bold whitespace-nowrap transition-all ${on ? 'text-black' : 'text-white'}`}
                        style={on ? { background: 'linear-gradient(180deg, var(--accent-light), var(--accent))', boxShadow: '0 0 22px rgb(var(--accent-rgb) / .5)' } : { background: 'rgb(255 255 255 / .05)', border: '1px solid rgb(var(--accent-rgb) / .3)' }}>
                        {m.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {model?.metric !== 'reps' && (
              <Stepper big decimals label={model?.metric === 'system' ? 'Added weight' : 'Weight'} suffix={unit} value={weight} set={setWeight} step={unit === 'kg' ? 2.5 : 5} />
            )}
            <div className="grid grid-cols-2 gap-2">
              <Stepper label="Reps" value={reps} set={setReps} step={1} min={1} />
              <Stepper label="Sets" value={sets} set={setSets} step={1} min={1} />
            </div>
            {model?.metric !== 'reps' && (
              <div className="rounded-[20px] px-3 py-3" style={GLOW}>
                <div className="text-center"><Label>Reps left in the tank · optional</Label></div>
                <div role="group" aria-label="Reps left in reserve (optional)" className="mt-2 flex justify-center gap-2">
                  {[0, 1, 2, 3, 4].map((n) => (
                    <button key={n} type="button" aria-pressed={rir === n} onClick={() => setRir(rir === n ? undefined : n)}
                      className={`w-11 h-11 rounded-full text-sm font-black transition-all ${rir === n ? 'text-black' : 'text-white'}`}
                      style={rir === n ? { background: 'linear-gradient(180deg, var(--accent-light), var(--accent))', boxShadow: '0 0 18px rgb(var(--accent-rgb) / .55)' } : ROUND_STYLE}>{n === 4 ? '4+' : n}</button>
                  ))}
                </div>
              </div>
            )}
            <p className="text-[11px] text-text-tertiary text-center">Log working sets only, not warm-ups. Saved as a short workout and rated straight away.</p>
            <Button fullWidth loading={busy} onClick={save}>Save and rate</Button>
          </div>
        )}
      </Modal>
    </>
  );
}
