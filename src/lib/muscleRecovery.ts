/**
 * Muscle recovery and weekly volume, from the member's own logged workouts.
 *
 * A workout log stores exercise names and sets, not muscles, and the muscle
 * tags on program exercises are unreliable (many read "Other"). So the muscles
 * an exercise works are read from its NAME here, with a share for each:
 * 1 for the muscle doing the work, less for the ones helping.
 *
 * Recovery is an estimate, not a measurement: every hard set adds fatigue to
 * the muscles it works, and that fatigue fades in a straight line over two to
 * three days. It answers "what did I train recently, and how much", which is
 * what decides what is sensible to train next. Pure functions, unit-tested.
 */

export const MUSCLES = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'traps', 'core', 'glutes', 'quads', 'hamstrings', 'calves'] as const;
export type Muscle = typeof MUSCLES[number];
export const MUSCLE_LABEL: Record<Muscle, string> = {
  chest: 'Chest', back: 'Back', shoulders: 'Shoulders', biceps: 'Biceps', triceps: 'Triceps', forearms: 'Forearms',
  traps: 'Traps', core: 'Core', glutes: 'Glutes', quads: 'Quads', hamstrings: 'Hamstrings', calves: 'Calves',
};
type Shares = Partial<Record<Muscle, number>>;

// First rule that matches wins, so the specific names come before the general
// ones: "leg curl" before "curl", "calf raise" before "raise", and so on.
const RULES: [RegExp, Shares][] = [
  [/\b(romanian|stiff|rdl|single[- ]?leg(ged)? deadlift|one[- ]?leg(ged)? deadlift)\b/, { hamstrings: 1, glutes: .7, back: .4 }],
  [/deadlift/, { hamstrings: .7, glutes: .8, back: .8, quads: .4, traps: .3, forearms: .3 }],
  [/good morning|nordic/, { hamstrings: 1, glutes: .5, back: .4 }],
  [/(leg|hamstring|ham) curl/, { hamstrings: 1 }],
  [/leg extension|sissy/, { quads: 1 }],
  [/back extension|hyperextension|superman/, { back: .6, glutes: .5, hamstrings: .4 }],
  [/hip thrust|glute bridge|bridge march|kickback|abduct|hip abduction/, { glutes: 1, hamstrings: .4 }],
  [/calf|calves|toe press/, { calves: 1 }],
  [/thruster/, { quads: .8, shoulders: .7, glutes: .5, triceps: .3 }],
  [/lunge|split squat|step[- ]?up/, { quads: 1, glutes: .8, hamstrings: .3 }],
  [/squat|leg press|wall sit|pistol/, { quads: 1, glutes: .7, hamstrings: .3 }],
  [/swing/, { glutes: .8, hamstrings: .8, back: .4, core: .3 }],
  [/snatch|clean|high pull/, { glutes: .6, hamstrings: .5, shoulders: .5, traps: .5, back: .4 }],
  [/get[- ]?up|windmill/, { core: .8, shoulders: .6, glutes: .4 }],
  [/farmer|carry/, { forearms: 1, traps: .6, core: .4 }],
  [/shrug/, { traps: 1 }],
  [/upright row/, { shoulders: 1, traps: .7 }],
  [/face pull|rear delt|reverse (fly|flye|pec)|pull[- ]?apart/, { shoulders: .8, traps: .5, back: .3 }],
  [/chin[- ]?up/, { back: 1, biceps: .7, forearms: .3 }],
  [/pull[- ]?up|pull ?down|pulldown|inverted row/, { back: 1, biceps: .5, forearms: .3 }],
  [/\b(rowing|rower|row machine)\b/, {}],
  [/\brows?\b/, { back: 1, biceps: .4, traps: .4 }],
  [/(tricep|triceps|bench|chair) dips?/, { triceps: 1, chest: .4, shoulders: .3 }],
  [/\bdips?\b/, { chest: .8, triceps: .8, shoulders: .4 }],
  [/(pike|handstand) push/, { shoulders: 1, triceps: .5 }],
  [/diamond|close[- ]?grip (push|bench)/, { triceps: 1, chest: .6, shoulders: .3 }],
  [/(shoulder|overhead|military|arnold|push|standing|strict|angled) press|\bohp\b/, { shoulders: 1, triceps: .5 }],
  [/bench|chest press|floor press|hammer press|push[- ]?ups?|plank to push/, { chest: 1, triceps: .5, shoulders: .5 }],
  [/\bfly|flye|pec deck|crossover/, { chest: 1, shoulders: .3 }],
  [/(leg|knee) raise|crunch|sit[- ]?up|plank|twist|v[- ]?up|flutter|dead bug|bird dog|hollow|rollout|pallof|side bend|mountain climber|bicycle|jackknife|scissors|bear crawl|figure 8|pass through/, { core: 1 }],
  [/(lateral|front|side) raise|\braises?\b/, { shoulders: 1 }],
  [/wrist/, { forearms: 1 }],
  [/hammer curl/, { biceps: .8, forearms: .6 }],
  [/curl/, { biceps: 1, forearms: .3 }],
  [/tricep|triceps|skull|push ?down|pushdown|extension/, { triceps: 1 }],
  [/burpee/, { quads: .5, chest: .3, core: .3 }],
];

/** The muscles an exercise works, by name. Empty when it is cardio or not recognised. */
export function musclesWorked(name: unknown): Shares {
  if (typeof name !== 'string') return {};
  const n = name.toLowerCase();
  for (const [re, shares] of RULES) if (re.test(n)) return shares;
  return {};
}

export interface LoggedWorkout {
  completedAt?: unknown;
  exercises?: { name?: string; sets?: { weight?: number; reps?: number; completed?: boolean }[] }[] | unknown;
}
const toMs = (v: unknown): number => {
  if (!v) return NaN;
  const d = (v as { toDate?: () => Date })?.toDate?.() ?? (typeof (v as { seconds?: number }).seconds === 'number' ? new Date((v as { seconds: number }).seconds * 1000) : new Date(v as string | number | Date));
  return d instanceof Date ? d.getTime() : NaN;
};
/** Sets that were actually done: marked completed, or, on older logs with no mark, any set with reps. */
const doneSets = (sets: unknown): number => Array.isArray(sets)
  ? sets.filter((s) => s && (s.completed === true || (s.completed === undefined && Number(s.reps) > 0))).length : 0;

const HOUR = 3_600_000;
/** Ten hard sets for a muscle in one session is treated as fully fatiguing it. */
const FULL_FATIGUE_SETS = 10;
/** Hours until a session's fatigue is gone: three days for the big muscle groups, two for the small ones. */
const RECOVERY_HOURS: Record<Muscle, number> = { chest: 72, back: 72, quads: 72, hamstrings: 72, glutes: 72, shoulders: 48, biceps: 48, triceps: 48, forearms: 48, traps: 48, core: 48, calves: 48 };

export interface MuscleState { muscle: Muscle; label: string; recovery: number; weeklySets: number; lastTrainedHours: number | null; /** Hours until it counts as fresh again (85%); 0 when it already is. */ freshInHours: number }

/**
 * Where every muscle stands now: recovery 0-100 (100 is fully fresh), sets in
 * the last seven days (1 per set for the main muscle, half for a helper),
 * and hours since it was last trained.
 */
export function muscleStates(workouts: LoggedWorkout[], now = Date.now()): MuscleState[] {
  const fatigue = Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<Muscle, number>;
  const weekly = Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<Muscle, number>;
  const last = Object.fromEntries(MUSCLES.map((m) => [m, null])) as Record<Muscle, number | null>;
  const parts = Object.fromEntries(MUSCLES.map((m) => [m, []])) as unknown as Record<Muscle, { d: number; ageH: number }[]>;
  for (const w of workouts) {
    const at = toMs(w.completedAt); if (!Number.isFinite(at) || at > now) continue;
    const ageH = (now - at) / HOUR; if (ageH > 7 * 24) continue;
    const dose = {} as Record<Muscle, number>, direct = {} as Record<Muscle, number>;
    for (const ex of Array.isArray(w.exercises) ? w.exercises : []) {
      const n = doneSets(ex?.sets); if (!n) continue;
      for (const [m, share] of Object.entries(musclesWorked(ex?.name)) as [Muscle, number][]) {
        dose[m] = (dose[m] ?? 0) + n * share;
        direct[m] = (direct[m] ?? 0) + n * (share >= .8 ? 1 : share >= .4 ? .5 : 0);
      }
    }
    for (const m of Object.keys(dose) as Muscle[]) {
      weekly[m] += direct[m] ?? 0;
      if (last[m] === null || ageH < (last[m] as number)) last[m] = ageH;
      const left = Math.max(0, 1 - ageH / RECOVERY_HOURS[m]);
      fatigue[m] += Math.min(1, dose[m] / FULL_FATIGUE_SETS) * left;
      parts[m].push({ d: Math.min(1, dose[m] / FULL_FATIGUE_SETS), ageH });
    }
  }
  const freshIn = (m: Muscle) => {
    for (let h = 0; h <= 96; h++) {
      const f = parts[m].reduce((a, x) => a + x.d * Math.max(0, 1 - (x.ageH + h) / RECOVERY_HOURS[m]), 0);
      if (1 - Math.min(1, f) >= 0.85) return h;
    }
    return 96;
  };
  return MUSCLES.map((m) => ({
    muscle: m, label: MUSCLE_LABEL[m],
    recovery: Math.round(100 * (1 - Math.min(1, fatigue[m]))),
    weeklySets: Math.round(weekly[m] * 2) / 2,
    lastTrainedHours: last[m] === null ? null : Math.round(last[m] as number),
    freshInHours: freshIn(m),
  }));
}

/** The freshest muscles to train next: fully or nearly recovered, least recently trained first. */
export function readyToTrain(states: MuscleState[], count = 3): MuscleState[] {
  return states.filter((s) => s.recovery >= 85)
    .sort((a, b) => (b.lastTrainedHours ?? 1e9) - (a.lastTrainedHours ?? 1e9) || a.weeklySets - b.weeklySets)
    .slice(0, count);
}

/** The exercises that trained a muscle in the last seven days and how many sets of each, most first. Only ones where it does a real share of the work. */
export function recentExercisesFor(workouts: LoggedWorkout[], muscle: Muscle, now = Date.now()): { name: string; sets: number }[] {
  const sets = new Map<string, number>();
  for (const w of workouts) {
    const at = toMs(w.completedAt); if (!Number.isFinite(at) || at > now || now - at > 7 * 24 * HOUR) continue;
    for (const ex of Array.isArray(w.exercises) ? w.exercises : []) {
      const n = doneSets(ex?.sets); if (!n || !ex?.name || (musclesWorked(ex.name)[muscle] ?? 0) < .4) continue;
      sets.set(ex.name, (sets.get(ex.name) ?? 0) + n);
    }
  }
  return [...sets].map(([name, n]) => ({ name, sets: n })).sort((a, b) => b.sets - a.sets);
}
