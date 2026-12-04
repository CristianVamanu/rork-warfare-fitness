import { exerciseKey } from './exerciseName';
import type { DoneSet, PastSession } from './progression';

/**
 * The completed, weighted sets of the last `n` sessions that included an
 * exercise, newest first, with each session's date and any reps-in-reserve
 * the member logged. Feeds the progression engine (lib/progression).
 * Pure: takes workouts already loaded (newest first), so the browser and
 * the server share it.
 */
interface LoggedWorkout {
  completedAt?: unknown;
  exercises?: unknown;
}

const toDate = (v: unknown): Date | null => {
  if (!v) return null;
  if (v instanceof Date) return v;
  const t = v as { toDate?: () => Date; seconds?: number; _seconds?: number };
  if (typeof t.toDate === 'function') return t.toDate();
  const secs = typeof t.seconds === 'number' ? t.seconds : t._seconds;
  if (typeof secs === 'number') return new Date(secs * 1000);
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

export function exerciseHistory(workouts: LoggedWorkout[], exerciseName: string, n = 6): PastSession[] {
  const target = exerciseKey(exerciseName);
  if (!target) return [];
  const out: PastSession[] = [];
  for (const w of workouts) {
    const exercises = Array.isArray(w.exercises) ? (w.exercises as Array<{ name?: unknown; sets?: unknown }>) : [];
    const match = exercises.find((ex) => exerciseKey(ex?.name) === target);
    if (!match) continue;
    const sets: DoneSet[] = [];
    for (const s of (Array.isArray(match.sets) ? match.sets : []) as Array<Record<string, unknown>>) {
      const weight = Number(s?.weight), reps = Number(s?.reps);
      if (!s?.completed || !(weight > 0) || !(reps > 0)) continue;
      const rir = typeof s.rir === 'number' && s.rir >= 0 ? s.rir : undefined;
      sets.push(rir === undefined ? { weight, reps } : { weight, reps, rir });
    }
    if (sets.length) out.push({ date: toDate(w.completedAt), sets });
    if (out.length >= n) break;
  }
  return out;
}
