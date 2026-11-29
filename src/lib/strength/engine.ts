import { exerciseKey } from '../exerciseName';

/**
 * Warfare Strength Ranks: the scoring engine. Pure and deterministic: the same
 * set, bodyweight, sex and config version always give the same rating, so the
 * server (the only place a rating is ever written) and the calculator agree.
 *
 * How a set becomes a rating (docs/STRENGTH_RANKS.md has the full reasoning):
 *  1. Estimated 1RM, Epley: weight x (1 + reps / 30), reps capped at 30.
 *     Reps in reserve, when logged, are added to the reps (capped) because a
 *     set of 5 with 2 left is closer to a 7-rep max than a 5-rep max.
 *  2. Bodyweight scaling, allometric: strength grows with about bodyweight^(2/3)
 *     rather than with bodyweight itself, so dividing by bodyweight flatters
 *     light lifters and dividing by nothing flatters heavy ones. We compare
 *     e1RM / bw^0.67. For lifts where the body IS the load (pull-ups, dips) the
 *     measure is total load moved over the bodyweight share of it.
 *  3. The scaled number is placed on a per-exercise, per-sex line through two
 *     anchors (the start of Bronze, 200, and the start of Apex, 900).
 *
 * The anchors in DEFAULT_STRENGTH_CONFIG are editorial starting standards,
 * not measured from Warfare Fitness data. They are labelled provisional in
 * the app until enough qualifying sets exist to calibrate from.
 */

export type StrengthSex = 'male' | 'female';
export type StrengthMetric = 'load' | 'system' | 'reps';

export interface RankDef { key: string; name: string; min: number; color: string; desc: string }
export interface Anchors { a200: number; a900: number }
export interface ExerciseModel {
  id: string;
  name: string;
  category: 'barbell' | 'bodyweight';
  /** load: external weight. system: bodyweight share + added weight. reps: repetitions only. */
  metric: StrengthMetric;
  /** exerciseKey() values that mean this lift. */
  keys: string[];
  /** Share of bodyweight that is lifted (system metric only). */
  bwFraction?: number;
  anchors: Record<StrengthSex, Anchors>;
  enabled: boolean;
  /** Counts toward the overall strength index. */
  compound: boolean;
}
export interface StrengthConfig {
  version: number;
  calibratedAt: string;
  note: string;
  ranks: RankDef[];
  bwExponent: number;
  refBw: Record<StrengthSex, number>;
  rirCap: number;
  /** Legacy records only (no warm-up flag): a set below this share of the session's top load is treated as a warm-up. */
  workingSetShare: number;
  sample: { experimental: number; provisional: number; reliable: number };
  overallMinExercises: number;
  exercises: Record<string, ExerciseModel>;
}

export const DEFAULT_RANKS: RankDef[] = [
  { key: 'recruit', name: 'Recruit', min: 1, color: '#8A9099', desc: 'You are on the board. Every ranked lift starts here.' },
  { key: 'bronze', name: 'Bronze', min: 200, color: '#C97B45', desc: 'The basics are in place.' },
  { key: 'silver', name: 'Silver', min: 300, color: '#C9CED6', desc: 'Stronger than most people who train casually.' },
  { key: 'gold', name: 'Gold', min: 400, color: '#F0B63C', desc: 'Solid, trained strength.' },
  { key: 'platinum', name: 'Platinum', min: 500, color: '#DDE3EA', desc: 'Years of consistent lifting show here.' },
  { key: 'diamond', name: 'Diamond', min: 600, color: '#9ED6FF', desc: 'Advanced. Few lifters in any gym reach this.' },
  { key: 'elite', name: 'Elite', min: 700, color: '#F5A623', desc: 'Competitive-level strength.' },
  { key: 'titan', name: 'Titan', min: 800, color: '#A8AEB8', desc: 'Exceptional. Rare at any bodyweight.' },
  { key: 'apex', name: 'Apex', min: 900, color: '#FFD875', desc: 'The top of the ladder.' },
];

const ex = (id: string, name: string, keys: string[], m: [number, number], f: [number, number], extra: Partial<ExerciseModel> = {}): ExerciseModel => ({
  id, name, keys, category: 'barbell', metric: 'load', enabled: true, compound: true,
  anchors: { male: { a200: m[0], a900: m[1] }, female: { a200: f[0], a900: f[1] } }, ...extra,
});

/** Version 1: editorial provisional standards. Load anchors are the estimated
 *  1RM as a multiple of bodyweight for the reference lifter (80 kg man, 60 kg
 *  woman); system anchors are total load over the bodyweight share; reps
 *  anchors are repetitions. */
export const DEFAULT_STRENGTH_CONFIG: StrengthConfig = {
  version: 1,
  calibratedAt: '2026-11-29',
  note: 'Provisional starting standards set by Warfare Fitness. Not yet calibrated from member data.',
  ranks: DEFAULT_RANKS,
  bwExponent: 0.67,
  refBw: { male: 80, female: 60 },
  rirCap: 3,
  workingSetShare: 0.6,
  sample: { experimental: 100, provisional: 1000, reliable: 10000 },
  overallMinExercises: 3,
  exercises: {
    bench: ex('bench', 'Bench Press', ['benchpress'], [0.5, 2.0], [0.25, 1.3]),
    squat: ex('squat', 'Squat', ['squat', 'backsquat', 'classicsquat'], [0.75, 2.75], [0.5, 2.1]),
    deadlift: ex('deadlift', 'Deadlift', ['deadlift'], [1.0, 3.25], [0.6, 2.6]),
    ohp: ex('ohp', 'Overhead Press', ['overheadpress', 'militarypress', 'standingoverheadpress', 'strictpress'], [0.35, 1.3], [0.2, 0.85]),
    row: ex('row', 'Barbell Row', ['row', 'bentoverrow'], [0.5, 1.8], [0.3, 1.2]),
    pullup: ex('pullup', 'Pull-Up', ['pullup', 'weightedpullup'], [1.04, 1.85], [1.0, 1.6], { category: 'bodyweight', metric: 'system', bwFraction: 1 }),
    chinup: ex('chinup', 'Chin-Up', ['chinup', 'weightedchinup'], [1.07, 1.9], [1.0, 1.65], { category: 'bodyweight', metric: 'system', bwFraction: 1, compound: false }),
    dip: ex('dip', 'Dip', ['dip', 'weighteddip', 'chestdip', 'parallelbardip'], [1.1, 2.0], [1.0, 1.7], { category: 'bodyweight', metric: 'system', bwFraction: 1, compound: false }),
    pushup: ex('pushup', 'Push-Up', ['pushup'], [10, 75], [3, 50], { category: 'bodyweight', metric: 'reps', compound: false }),
  },
};

export const LBS_PER_KG = 2.2046226218;
export const toKg = (w: number, unit: 'kg' | 'lbs') => (unit === 'lbs' ? w / LBS_PER_KG : w);

/** Epley. Reps are capped at 30: past that the formula is not a strength estimate. */
export function epley1RM(weight: number, reps: number): number {
  return weight * (1 + Math.min(Math.max(reps, 1), 30) / 30);
}

/** Reps to failure implied by the set. RIR is self-reported and gets less
 *  accurate the further from failure, so only the first `cap` are counted. */
export function effectiveReps(reps: number, rir: number | undefined, cap: number): number {
  const r = Number.isFinite(rir) && (rir as number) > 0 ? Math.min(Math.floor(rir as number), cap) : 0;
  return reps + r;
}

export function matchExercise(name: unknown, cfg: StrengthConfig): ExerciseModel | null {
  const key = exerciseKey(name);
  if (!key) return null;
  for (const m of Object.values(cfg.exercises)) if (m.enabled && m.keys.includes(key)) return m;
  return null;
}

export function rankIndex(score: number, ranks: RankDef[]): number {
  let i = 0;
  for (let k = 0; k < ranks.length; k++) if (score >= ranks[k].min) i = k;
  return i;
}

/** Position on the two-anchor line, 1 to 1000. Monotonic in x. */
export function scoreFromNormalised(x: number, a: Anchors): number {
  const raw = x <= a.a200 ? 1 + 199 * (x / a.a200) : 200 + 700 * ((x - a.a200) / (a.a900 - a.a200));
  return Math.round(Math.min(1000, Math.max(1, raw)));
}

export interface SetInput { weightKg: number; reps: number; rir?: number }
export type ScoreFailure = 'unsupported' | 'missing_bodyweight' | 'missing_sex' | 'invalid_set';
export interface ScoreResult {
  ok: true;
  exerciseId: string;
  score: number;
  rank: number;
  /** Estimated 1RM in kg. For system lifts this is the ADDED load (can be 0 or below). Null for reps-only lifts. */
  e1rmKg: number | null;
  /** Points to the next rank, or 0 at the top. */
  toNext: number;
  /** True when the result is far past the top anchor: held for review, never shown on a leaderboard. */
  implausible: boolean;
  usedRir: boolean;
  version: number;
}

export function scoreSet(model: ExerciseModel | null, sex: StrengthSex | undefined, bodyweightKg: number | undefined, set: SetInput, cfg: StrengthConfig):
  ScoreResult | { ok: false; reason: ScoreFailure } {
  if (!model || !model.enabled) return { ok: false, reason: 'unsupported' };
  if (sex !== 'male' && sex !== 'female') return { ok: false, reason: 'missing_sex' };
  const reps = Math.floor(set.reps);
  if (!(reps >= 1) || reps > 200) return { ok: false, reason: 'invalid_set' };
  const a = model.anchors[sex];
  let x: number, e1rm: number | null = null;
  const usedRir = model.metric !== 'reps' && (set.rir ?? 0) > 0;
  if (model.metric === 'reps') {
    x = reps;
  } else {
    if (!(bodyweightKg && bodyweightKg >= 30 && bodyweightKg <= 250)) return { ok: false, reason: 'missing_bodyweight' };
    const eff = effectiveReps(reps, set.rir, cfg.rirCap);
    if (model.metric === 'load') {
      if (!(set.weightKg > 0) || set.weightKg > 700) return { ok: false, reason: 'invalid_set' };
      e1rm = epley1RM(set.weightKg, eff);
      // Bodyweight-multiple the reference lifter would need for the same scaled strength.
      const ref = cfg.refBw[sex];
      x = (e1rm / Math.pow(bodyweightKg, cfg.bwExponent)) / Math.pow(ref, 1 - cfg.bwExponent);
    } else {
      const added = Number.isFinite(set.weightKg) && set.weightKg > 0 ? set.weightKg : 0;
      if (added > 300) return { ok: false, reason: 'invalid_set' };
      const own = (model.bwFraction ?? 1) * bodyweightKg;
      const total = epley1RM(own + added, eff);
      x = total / own;
      e1rm = total - own;
    }
  }
  const score = scoreFromNormalised(x, a);
  const rank = rankIndex(score, cfg.ranks);
  const next = cfg.ranks[rank + 1];
  return {
    ok: true, exerciseId: model.id, score, rank, e1rmKg: e1rm === null ? null : Math.round(e1rm * 10) / 10,
    toNext: next ? Math.max(0, next.min - score) : 0,
    implausible: x > a.a900 + (a.a900 - a.a200) * 0.35,
    usedRir, version: cfg.version,
  };
}

export interface LoggedSet { weight: number; reps: number; completed?: boolean; rir?: number; warmup?: boolean }

/** The sets of one logged exercise that count: completed, valid and not a
 *  warm-up. Workouts saved with the warm-up toggle carry `warmup` on every
 *  set, and that flag alone decides. Older records have no flag, so for them
 *  (loaded lifts only) a set far below the session's top load is treated as
 *  a warm-up instead. */
export function qualifyingSets(model: ExerciseModel, sets: LoggedSet[], unit: 'kg' | 'lbs', cfg: StrengthConfig): Array<SetInput & { index: number }> {
  const explicit = sets.some((s) => typeof s.warmup === 'boolean');
  const done = sets.map((s, index) => ({ index, weightKg: toKg(Number(s.weight) || 0, unit), reps: Math.floor(Number(s.reps) || 0), rir: typeof s.rir === 'number' && s.rir >= 0 ? s.rir : undefined, ok: s.completed !== false && s.warmup !== true }))
    .filter((s) => s.ok && s.reps >= 1 && (model.metric !== 'load' || s.weightKg > 0));
  const pick = ({ index, weightKg, reps, rir }: (typeof done)[number]) => ({ index, weightKg, reps, rir });
  if (explicit || model.metric !== 'load') return done.map(pick);
  const top = Math.max(0, ...done.map((s) => s.weightKg));
  return done.filter((s) => s.weightKg >= top * cfg.workingSetShare).map(pick);
}

/** Overall strength index: the mean of the best rating in each compound lift
 *  the member has a rating for. Null until enough different lifts are ranked,
 *  so one lift logged many times never makes an overall rank. */
export function overallIndex(best: Record<string, number>, cfg: StrengthConfig): number | null {
  const scores = Object.values(cfg.exercises).filter((m) => m.enabled && m.compound).map((m) => best[m.id]).filter((s): s is number => typeof s === 'number' && s > 0);
  if (scores.length < cfg.overallMinExercises) return null;
  return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
}

export const BW_BANDS = [50, 60, 70, 80, 90, 100, 110, 125];
/** Bodyweight band label used for leaderboard filters, e.g. "70-80". */
export function bwBand(kg: number): string {
  if (kg < BW_BANDS[0]) return `u${BW_BANDS[0]}`;
  for (let i = 0; i < BW_BANDS.length - 1; i++) if (kg < BW_BANDS[i + 1]) return `${BW_BANDS[i]}-${BW_BANDS[i + 1]}`;
  return `${BW_BANDS[BW_BANDS.length - 1]}+`;
}

/** The load (kg) needed for a single at this bodyweight to reach a score: the rank ladder shows it. */
export function loadForScore(model: ExerciseModel, sex: StrengthSex, bodyweightKg: number, score: number, cfg: StrengthConfig): number | null {
  const a = model.anchors[sex];
  const x = score <= 200 ? ((score - 1) / 199) * a.a200 : a.a200 + ((score - 200) / 700) * (a.a900 - a.a200);
  if (model.metric === 'reps') return Math.ceil(x);
  if (model.metric === 'load') return x * Math.pow(cfg.refBw[sex], 1 - cfg.bwExponent) * Math.pow(bodyweightKg, cfg.bwExponent);
  const own = (model.bwFraction ?? 1) * bodyweightKg;
  return x * own - own; // added load for a single
}

/** Checks an admin-edited config before it can be published. Returns problems, empty when valid. */
export function validateConfig(cfg: StrengthConfig): string[] {
  const out: string[] = [];
  if (cfg.ranks.length !== 9) out.push('There must be exactly nine ranks.');
  cfg.ranks.forEach((r, i) => {
    if (!r.name?.trim()) out.push(`Rank ${i + 1} has no name.`);
    if (i === 0 ? r.min !== 1 : !(r.min > cfg.ranks[i - 1].min)) out.push(`Rank ${i + 1} threshold must be above the one before it.`);
    if (r.min > 1000) out.push(`Rank ${i + 1} threshold is above 1000.`);
  });
  for (const m of Object.values(cfg.exercises)) for (const sex of ['male', 'female'] as const) {
    const a = m.anchors[sex];
    if (!(a.a200 > 0) || !(a.a900 > a.a200)) out.push(`${m.name} (${sex}): the Apex anchor must be above the Bronze anchor, and both above zero.`);
  }
  if (!(cfg.bwExponent > 0 && cfg.bwExponent <= 1)) out.push('Bodyweight exponent must be between 0 and 1.');
  // Monotonic: a heavier lift never scores lower, at several bodyweights.
  for (const m of Object.values(cfg.exercises)) for (const sex of ['male', 'female'] as const) for (const bw of [50, 80, 120]) {
    let prev = 0;
    for (let i = 1; i <= 60; i++) {
      const r = scoreSet(m, sex, bw, m.metric === 'reps' ? { weightKg: 0, reps: i * 2 } : { weightKg: i * (m.metric === 'load' ? 6 : 3), reps: 1 }, cfg);
      if (r.ok) { if (r.score < prev) { out.push(`${m.name} (${sex}) is not monotonic.`); break; } prev = r.score; }
    }
  }
  return out;
}
