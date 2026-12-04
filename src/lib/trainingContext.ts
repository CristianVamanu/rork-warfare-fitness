import type { HealthDaySummary } from './native/health';
import { readiness, lastDays, fmtMinutes, type DayMap } from './healthTrends';

/**
 * What the member's watch says about today, for the weight suggestions
 * (lib/progression): a low-readiness morning, and long leg-heavy cardio
 * done outside the app today or yesterday. Either one turns "add weight"
 * into "hold the weight"; nothing else changes, and it stays a suggestion.
 * Empty when there is no watch data. Pure, unit-tested.
 */
export interface TrainingContext {
  /** Set on a low-readiness day: the reason, e.g. "sleep 1h 20m under your usual". */
  lowReadiness?: string;
  /** Set after long leg-heavy cardio: e.g. "60 min run yesterday". */
  legLoad?: string;
}

/** Cardio that loads the legs. Walking is left out: it is everyday activity. */
const LEG_CARDIO: Array<[RegExp, string]> = [
  [/run|jog/i, 'run'], [/cycl|bik|spin/i, 'ride'], [/hik/i, 'hike'], [/stair|step/i, 'stair session'],
  [/soccer|football|rugby|basketball|hockey/i, 'match'], [/ski|snowboard/i, 'ski session'], [/elliptical|cross.?train/i, 'cross-trainer session'],
];
/** Shorter than this in total and the legs are treated as fresh. */
export const LEG_LOAD_MINUTES = 45;

function legLoadOn(day: HealthDaySummary | undefined): { minutes: number; label: string } | null {
  let minutes = 0, label = '', longest = 0;
  for (const w of day?.workouts ?? []) {
    const hit = LEG_CARDIO.find(([re]) => re.test(String(w?.type ?? '')));
    const m = Number(w?.minutes);
    if (!hit || !(m > 0)) continue;
    minutes += m;
    if (m > longest) { longest = m; label = hit[1]; }
  }
  return minutes >= LEG_LOAD_MINUTES ? { minutes, label } : null;
}

export function trainingContext(days: DayMap, now = new Date()): TrainingContext {
  const out: TrainingContext = {};
  if (!days.size) return out;

  const r = readiness(days, now);
  if (r.level === 'low') {
    // Name the signal that is furthest off, so the line says why.
    if (r.sleepDelta != null && r.sleepDelta <= -30) out.lowReadiness = `sleep ${fmtMinutes(r.sleepDelta)} under your usual`;
    else if (r.rhrDelta != null && r.rhrDelta >= 3) out.lowReadiness = `${r.hrSource === 'lowest' ? 'lowest' : 'resting'} heart rate ${r.rhrDelta} bpm above your usual`;
    else if (r.hrvDeltaPct != null && r.hrvDeltaPct <= -10) out.lowReadiness = `HRV ${Math.abs(r.hrvDeltaPct)}% under your usual`;
    else out.lowReadiness = 'your watch shows a low-recovery day';
  }

  const [yesterday, today] = lastDays(2, now);
  const t = legLoadOn(days.get(today)), y = legLoadOn(days.get(yesterday));
  if (t) out.legLoad = `${t.minutes} min ${t.label} today`;
  else if (y) out.legLoad = `${y.minutes} min ${y.label} yesterday`;
  return out;
}
