/**
 * Smart weight suggestions: what to lift on each set today, from the
 * member's recent sessions of the same exercise (up to six). Double
 * progression, the standard coaching method, plus what the log tells us:
 *
 *  - Every set hit the target reps last time  → add weight. With 3+ reps
 *    left in reserve on every rated set, add two steps.
 *  - Close (within 2 reps on average)          → same weight, beat last time's reps.
 *  - Well short twice in a row at that weight, or four sessions stuck at
 *    it                                        → drop about 10% and build back.
 *  - Recovery (lighter) session                → never add weight.
 *  - Low readiness on the watch, or long leg
 *    cardio before a lower-body lift          → hold instead of adding.
 *  - Two weeks or more since the lift          → come back 10% lighter (15% after four weeks).
 *  - Rep range clearly changed (did 12s, now 5s) → convert through estimated 1RM.
 *
 * Each set gets its own line: sets below last time's top weight (ramp-up
 * or back-off sets) keep their place in the pattern.
 *
 * Increments follow the kit: big lower-body lifts jump more than presses,
 * dumbbell and isolation work jumps least, unless the member has set their
 * own smallest jump. Results are rounded to what you can actually load.
 * Pure functions, unit-tested; the same code runs in the session screen
 * and in /api/training/suggestions.
 */
export type Unit = 'kg' | 'lbs';
export interface DoneSet {
  weight: number;
  reps: number;
  /** Reps in reserve the member logged for the set (4 means four or more). */
  rir?: number;
}
export interface SetPlan { weight: number; reps: number; lastWeight: number; lastReps: number }
export interface SuggestOptions {
  recovery?: boolean;
  /** The member's own smallest weight jump, in their unit. */
  step?: number;
  /** Days since the newest session in `sessions`. */
  daysSinceLast?: number;
  /** Why today is a low-readiness day (from the watch), when it is one. */
  lowReadiness?: string;
  /** Long leg-heavy cardio done today or yesterday, e.g. "60 min run yesterday". */
  legLoad?: string;
}

export interface Suggestion {
  weight: number;
  reps: number;
  /** One short line shown with the suggestion. */
  reason: string;
  kind: 'increase' | 'repeat' | 'deload' | 'hold';
  lastWeight: number;
  lastReps: number;
  /** One entry per set done last time, in order. Use `planFor` to read it. */
  sets: SetPlan[];
}

const LOWER = /squat|deadlift|leg press|hip thrust|rdl|romanian|good morning|lunge|split squat|hack/i;
const SMALL = /dumbbell|\bdb\b|curl|raise|fly|flye|extension|kickback|pullover|shrug|calf|face pull|cable|machine/i;

const validStep = (step?: number) => (typeof step === 'number' && step > 0 && step <= 25 ? step : undefined);

/** Weight step for one jump. `step` is the member's own smallest jump. */
export function increment(name: string, unit: Unit, step?: number): number {
  const own = validStep(step);
  const lower = LOWER.test(name);
  if (own) return lower ? own * 2 : own;
  if (SMALL.test(name) && !lower) return unit === 'lbs' ? 5 : 2;
  if (lower) return unit === 'lbs' ? 10 : 5;
  return unit === 'lbs' ? 5 : 2.5;
}

/** Nearest loadable weight (barbell plates or dumbbell steps). */
export function roundLoad(w: number, name: string, unit: Unit, step?: number): number {
  const s = validStep(step) ?? (SMALL.test(name) && !LOWER.test(name) ? (unit === 'lbs' ? 5 : 2) : (unit === 'lbs' ? 5 : 2.5));
  return Math.max(0, Math.round((Math.round(w / s) * s) * 100) / 100);
}

/** Estimated one-rep max (Epley). Reps in reserve count as reps; capped at 12 where the formula stops being reliable. */
export function e1rm(weight: number, reps: number, rir = 0): number {
  const r = Math.min(12, Math.max(1, reps + Math.min(4, Math.max(0, rir))));
  return r === 1 ? weight : weight * (1 + r / 30);
}

/** The weight that estimated 1RM supports for `reps`, leaving `reserve` reps in the tank. */
const weightFor = (max: number, reps: number, reserve: number) => max / (1 + Math.min(12, reps + reserve) / 30);

/** The plan line for set `index` today (extra sets repeat the last line). */
export function planFor(s: Suggestion, index: number): SetPlan {
  return s.sets[Math.min(Math.max(0, index), s.sets.length - 1)] ?? { weight: s.weight, reps: s.reps, lastWeight: s.lastWeight, lastReps: s.lastReps };
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/**
 * @param sessions completed working sets per past session, newest first
 *                 (only sets with weight > 0). Two are enough; up to six
 *                 let it spot a plateau.
 */
export function suggest(
  name: string,
  targetReps: number,
  sessions: DoneSet[][],
  unit: Unit,
  opts: SuggestOptions = {},
): Suggestion | null {
  const past = sessions.filter((s) => s.length > 0);
  const last = past[0];
  if (!last || !(targetReps > 0)) return null;
  const u = unit === 'lbs' ? 'lb' : 'kg';
  const round = (w: number) => roundLoad(w, name, unit, opts.step);
  const topOf = (s: DoneSet[]) => Math.max(...s.map((x) => x.weight));
  const minAt = (s: DoneSet[], w: number) => Math.min(...s.filter((x) => x.weight === w).map((x) => x.reps));

  // The working weight is the heaviest one used; judge the sets done at it.
  const top = topOf(last);
  const atTop = last.filter((s) => s.weight === top);
  const minReps = Math.min(...atTop.map((s) => s.reps));
  const maxReps = Math.max(...atTop.map((s) => s.reps));
  const avgReps = atTop.reduce((a, s) => a + s.reps, 0) / atTop.length;
  const rated = atTop.filter((s) => typeof s.rir === 'number').map((s) => s.rir as number);
  // "Easy": every rated top set left three or more reps in the tank.
  const easy = rated.length > 0 && Math.min(...rated) >= 3;

  const firstTop = last.findIndex((s) => s.weight === top);
  const build = (weight: number, reps: number, kind: Suggestion['kind'], reason: string): Suggestion => ({
    weight, reps, kind, reason, lastWeight: top, lastReps: minReps,
    sets: last.map((s, i) => {
      const lastLine = { lastWeight: s.weight, lastReps: s.reps };
      if (s.weight === top) return { weight, reps, ...lastLine };
      // Ramp-up sets before the top weight stay as they were; back-off sets
      // after it keep their share of the top weight.
      if (i < firstTop) return { weight: Math.min(s.weight, weight), reps: s.reps, ...lastLine };
      return { weight: Math.min(weight, round(s.weight * (weight / top))), reps: s.reps, ...lastLine };
    }),
  });

  if (opts.recovery) {
    return build(top, targetReps, 'hold', `Recovery day: stay at ${fmt(top)} ${u}, no jump today.`);
  }

  // Time off: come back lighter, then the normal rules take over.
  const days = opts.daysSinceLast;
  if (typeof days === 'number' && days >= 14) {
    const w = round(top * (days >= 28 ? 0.85 : 0.9));
    if (w < top) {
      const weeks = Math.floor(days / 7);
      return build(w, targetReps, 'deload', `${weeks} weeks since you last did this. Start at ${fmt(w)} ${u} and build back up.`);
    }
  }

  // The rep range changed since last time: convert through estimated 1RM
  // instead of pretending the old weight still fits. The bar is high on
  // purpose: a program written as "8-12" arrives here with a target of 8,
  // and reaching 12 in that range is ordinary progress, not a new range.
  if (minReps > targetReps * 2 && minReps >= targetReps + 5) {
    const w = Math.min(round(weightFor(e1rm(top, minReps), targetReps, 2)), round(top * 1.25));
    if (w > top + increment(name, unit, opts.step)) {
      return build(w, targetReps, 'increase', `You did ${minReps} reps at ${fmt(top)} ${u}. For ${targetReps} reps that is about ${fmt(w)} ${u}.`);
    }
  }
  if (maxReps <= targetReps - 5) {
    const best = Math.max(...atTop.map((s) => e1rm(s.weight, s.reps, s.rir)));
    const w = round(weightFor(best, targetReps, 1));
    if (w > 0 && w < top) {
      return build(w, targetReps, 'deload', `${fmt(top)} ${u} was ${maxReps} reps. For ${targetReps} reps start around ${fmt(w)} ${u}.`);
    }
  }

  if (minReps >= targetReps) {
    const inc = increment(name, unit, opts.step) * (easy ? 2 : 1);
    const w = round(top + inc);
    // The watch says go easy: the weight was earned, but today is not the
    // day to add it. Leg cardio only holds back lower-body lifts.
    const tired = opts.legLoad && LOWER.test(name) ? opts.legLoad : opts.lowReadiness;
    if (tired) {
      const line = tired.charAt(0).toUpperCase() + tired.slice(1);
      return build(top, targetReps, 'hold', `${line}. Hold ${fmt(top)} ${u} today and add weight next time.`);
    }
    const why = easy ? `All sets hit ${targetReps}+ reps with 3+ left in the tank.` : `All sets hit ${targetReps}+ reps last time.`;
    return build(w, targetReps, 'increase', `${why} Add ${fmt(w - top)} ${u}.`);
  }

  // Stalled: well short last time AND the session before at the same weight.
  // Stopping early with plenty in reserve is not a stall.
  const prev = past[1];
  const prevShort = !!prev && topOf(prev) === top && minAt(prev, top) < targetReps;
  if (avgReps < targetReps - 2 && prevShort && !easy) {
    const w = round(top * 0.9);
    return build(w, targetReps, 'deload', `Stuck at ${fmt(top)} ${u} two sessions running. Drop to ${fmt(w)} ${u} and build back up.`);
  }
  // Plateau: four sessions in a row at this weight without hitting the target.
  const stuck = past.slice(0, 4);
  // Reps still climbing at that weight is progress, not a plateau.
  const repsAt = (s: DoneSet[]) => s.filter((x) => x.weight === top).reduce((a, x) => a + x.reps, 0) / Math.max(1, s.filter((x) => x.weight === top).length);
  if (stuck.length === 4 && !easy && stuck.every((s) => topOf(s) === top && minAt(s, top) < targetReps) && avgReps <= repsAt(stuck[3])) {
    const w = round(top * 0.9);
    if (w < top) return build(w, targetReps, 'deload', `Four sessions at ${fmt(top)} ${u} without hitting ${targetReps} reps. Drop to ${fmt(w)} ${u} and build back up.`);
  }

  const aim = Math.min(targetReps, minReps + 1);
  return build(top, aim, 'repeat', `Same weight. Beat last time: aim for ${aim} reps on every set.`);
}

/** A past session of one exercise, as `exerciseHistory` returns it. */
export interface PastSession { date: Date | null; sets: DoneSet[] }

/** `suggest` from dated history: works out the days since the last session itself. */
export function suggestFromHistory(
  name: string,
  targetReps: number,
  history: PastSession[],
  unit: Unit,
  opts: Omit<SuggestOptions, 'daysSinceLast'> = {},
  now: Date = new Date(),
): Suggestion | null {
  const filled = history.filter((h) => h.sets.length > 0);
  const lastDate = filled[0]?.date ?? null;
  const daysSinceLast = lastDate ? Math.floor((now.getTime() - lastDate.getTime()) / 86_400_000) : undefined;
  return suggest(name, targetReps, filled.map((h) => h.sets), unit, { ...opts, daysSinceLast });
}

/** Smallest-jump choices offered in Settings, per unit. */
export const STEP_CHOICES: Record<Unit, number[]> = { kg: [1, 2.5, 5], lbs: [2.5, 5, 10] };
/** The member's saved step if it is valid for their unit, otherwise undefined (automatic). */
export function memberStep(value: unknown, unit: Unit): number | undefined {
  return typeof value === 'number' && STEP_CHOICES[unit].includes(value) ? value : undefined;
}
