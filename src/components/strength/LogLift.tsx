'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { Plus } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import { completeWorkout } from '@/lib/actions';
import { newWorkoutEventId } from '@/lib/workoutOutbox';
import { scoreWorkoutRemote } from '@/lib/strength/client';
import type { WorkoutScore } from '@/lib/strength/server';
import type { ExerciseModel } from '@/lib/strength/engine';
import { StrengthResults } from './StrengthResults';

const field = 'mt-1 w-full rounded-xl bg-surface-elevated border border-white/10 px-3 py-2.5 text-base text-white';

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
              <label className="block text-xs text-text-secondary">Lift
                <select className={field} value={id} onChange={(e) => setId(e.target.value)}>{lifts.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
              </label>
            )}
            <div className="grid grid-cols-3 gap-2">
              {model?.metric !== 'reps' && (
                <label className="text-xs text-text-secondary">{model?.metric === 'system' ? `Added (${unit})` : `Weight (${unit})`}
                  <input inputMode="decimal" className={field} value={weight} placeholder={model?.metric === 'system' ? '0' : ''} onChange={(e) => setWeight(e.target.value.replace(/[^0-9.]/g, ''))} />
                </label>
              )}
              <label className="text-xs text-text-secondary">Reps<input inputMode="numeric" className={field} value={reps} onChange={(e) => setReps(e.target.value.replace(/\D/g, ''))} /></label>
              <label className="text-xs text-text-secondary">Sets<input inputMode="numeric" className={field} value={sets} onChange={(e) => setSets(e.target.value.replace(/\D/g, ''))} /></label>
            </div>
            {model?.metric !== 'reps' && (
              <div role="group" aria-label="Reps left in reserve (optional)" className="flex items-center gap-1.5">
                <span className="text-xs text-text-secondary mr-1">Reps left (optional)</span>
                {[0, 1, 2, 3, 4].map((n) => (
                  <button key={n} type="button" aria-pressed={rir === n} onClick={() => setRir(rir === n ? undefined : n)} className={`min-w-[36px] h-9 rounded-full text-xs font-bold border ${rir === n ? 'bg-accent text-black border-accent' : 'border-white/12 text-text-secondary'}`}>{n === 4 ? '4+' : n}</button>
                ))}
              </div>
            )}
            <p className="text-[11px] text-text-tertiary">Log working sets only, not warm-ups. This is saved as a short workout and rated straight away.</p>
            <Button fullWidth loading={busy} onClick={save}>Save and rate</Button>
          </div>
        )}
      </Modal>
    </>
  );
}
