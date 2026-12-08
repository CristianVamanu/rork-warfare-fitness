// Cardio recorded by a watch or phone (Apple Health, Health Connect) counted
// toward the Cardio score, which used to see only cardio exercises logged
// inside an in-app workout: a member who ran with their watch scored 0.
//
// Each cardio-type watch workout becomes one entry carrying its own minutes.
// One that overlaps an in-app session is left out: that session is already
// counted, and a watch left recording through a lifting session is not cardio.
import type { HealthDaySummary } from '@/lib/native/health';
import { toMillis, type StatWorkout } from '@/lib/combatStats';

// Workout type names as HealthKit / Health Connect report them (camelCase or
// spaced). Strength, yoga, pilates, stretching and "other" are not cardio.
const CARDIO_TYPE = /run|jog|sprint|cycl|bik|swim|row|ellip|stair|hik|walk|ruck|hiit|highintensity|interval|cardio|jumprope|jump rope|skipping|skat|ski|snowboard|danc|box|soccer|football|basketball|tennis|squash|badminton|hockey|rugby|handball|volleyball|paddl|surf|climb/i;
const NOT_CARDIO = /strength|weight|yoga|pilates|flexib|stretch|mind|breath|cooldown|preparation/i;
export const isCardioWorkoutType = (type: string | undefined): boolean => !!type && CARDIO_TYPE.test(type.replace(/[\s_-]+/g, '')) && !NOT_CARDIO.test(type);

const MIN = 60_000;
const MAX_MINUTES = 300; // one session; guards a watch left recording all day

/** In-app sessions as [start, end] in ms, padded by ten minutes each side. */
function appWindows(appWorkouts: StatWorkout[]): [number, number][] {
  const out: [number, number][] = [];
  for (const w of appWorkouts) {
    const end = toMillis(w.completedAt); if (end === null) continue;
    out.push([end - Math.max(0, w.duration ?? 0) * MIN - 10 * MIN, end + 10 * MIN]);
  }
  return out;
}

/** The watch's cardio workouts as score entries, without those an in-app session already covers. */
export function watchCardioWorkouts(days: Iterable<HealthDaySummary>, appWorkouts: StatWorkout[]): StatWorkout[] {
  const windows = appWindows(appWorkouts);
  const appDays = new Set(appWorkouts.map((w) => toMillis(w.completedAt)).filter((t): t is number => t !== null).map((t) => new Date(t).toLocaleDateString('sv-SE')));
  const out: StatWorkout[] = [];
  for (const d of days) {
    for (const w of d.workouts ?? []) {
      const minutes = Math.min(MAX_MINUTES, Number(w.minutes) || 0);
      if (minutes < 1 || !isCardioWorkoutType(w.type)) continue;
      const start = w.start ? Date.parse(w.start) : NaN;
      if (Number.isNaN(start)) {
        // No start time to compare: on a day with an in-app session it may be the same one.
        if (appDays.has(d.date)) continue;
        out.push({ completedAt: Date.parse(`${d.date}T12:00:00`), duration: minutes, cardioMinutes: minutes });
        continue;
      }
      const end = start + minutes * MIN;
      if (windows.some(([a, b]) => start < b && end > a)) continue;
      out.push({ completedAt: end, duration: minutes, cardioMinutes: minutes });
    }
  }
  return out;
}
