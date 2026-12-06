/**
 * "Build my program" by AI: the member answers a few questions, the model
 * arranges exercises FROM THE LIBRARY into a week, and everything it returns
 * is checked here before the member ever sees it.
 *
 * The self-serve version of this was removed once because nothing bounded
 * the output. This one is bounded three ways, all in code, not in the prompt:
 *  1. The model can only use exercises that survived `candidateExercises`
 *     (equipment the member has; nothing that loads an area they told us to
 *     leave alone). A name that is not on that list is dropped.
 *  2. Sets, reps, rest, exercises per session and days per week are clamped
 *     to ranges that depend on the member's experience (`sanitizeAiProgram`).
 *  3. The result is an ordinary personal program (lib/customProgram), saved
 *     through the same endpoint and validation as before.
 *
 * Injuries: we are not medical professionals. An area the member flags is
 * excluded completely, not "worked around", and the screen tells them to see
 * a professional. Pure functions, unit-tested.
 */
import { exerciseKey } from './exerciseName';
import { DAY_NAMES, readReps, type CustomDay, type CustomExercise, type CustomProgramInput } from './customProgram';

export const GOALS = [
  { id: 'build-muscle', label: 'Build muscle', hint: 'Size and shape' },
  { id: 'lose-fat', label: 'Lose weight', hint: 'Burn fat, keep muscle' },
  { id: 'strength', label: 'Get stronger', hint: 'Lift more on the big lifts' },
  { id: 'endurance', label: 'Improve endurance', hint: 'Keep going for longer' },
  { id: 'general-fitness', label: 'Be more active', hint: 'Feel and move better' },
] as const;
export const STYLES = [
  { id: 'full-body', label: 'Full Body', hint: 'Balanced' },
  { id: 'upper-body', label: 'Upper Body', hint: 'Arms & Back' },
  { id: 'lower-body', label: 'Lower Body', hint: 'Legs & Glutes' },
  { id: 'core', label: 'Core Focus', hint: 'Abs & Core' },
] as const;
/** Kit a member can tick. Bodyweight is "nothing else": ticking it clears the rest. */
export const KIT = [
  { id: 'dumbbells', label: 'Dumbbells' },
  { id: 'barbell', label: 'Barbell' },
  { id: 'machines', label: 'Machines' },
  { id: 'bands', label: 'Resistance bands' },
  { id: 'bodyweight', label: 'Bodyweight only' },
] as const;
/** "Intensity" on screen; it sets the volume, rep ranges and exercise choice the way experience does. */
export const EXPERIENCE = [
  { id: 'beginner', label: 'Beginner / Light', hint: 'New, or back after a break' },
  { id: 'intermediate', label: 'Moderate', hint: 'Training steadily for 6+ months' },
  { id: 'advanced', label: 'Advanced / Intense', hint: 'Years of consistent lifting' },
] as const;
export const AREAS = [
  { id: 'shoulder', label: 'Shoulder' },
  { id: 'elbow', label: 'Elbow' },
  { id: 'wrist', label: 'Wrist or hand' },
  { id: 'neck', label: 'Neck' },
  { id: 'lower-back', label: 'Lower back' },
  { id: 'hip', label: 'Hip' },
  { id: 'knee', label: 'Knee' },
  { id: 'ankle', label: 'Ankle or foot' },
] as const;
export const MINUTES = [15, 20, 30, 45, 60, 90] as const;
export const DAYS = [2, 3, 4, 5, 6] as const;
export const WEEKS = [4, 6, 8, 12] as const;

export type GoalId = typeof GOALS[number]['id'];
export type StyleId = typeof STYLES[number]['id'];
export type KitId = typeof KIT[number]['id'];
export type ExperienceId = typeof EXPERIENCE[number]['id'];
export type AreaId = typeof AREAS[number]['id'];

export interface BuildAnswers {
  goal: GoalId;
  style: StyleId;
  /** What the member has. ['bodyweight'] means nothing at all. */
  kit: KitId[];
  experience: ExperienceId;
  daysPerWeek: number;
  minutes: number;
  /** Areas to leave out completely (pain, injury, told to rest it). */
  avoidAreas: AreaId[];
  weeks: number;
}

export interface LibraryExercise { name: string; aliases?: string[]; muscleGroups?: string[]; equipment?: string[] }

const oneOf = <T extends string>(v: unknown, list: readonly { id: T }[], fallback: T): T => (list.some((x) => x.id === v) ? (v as T) : fallback);
const clamp = (v: unknown, lo: number, hi: number, fallback: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback; };
const label = <T extends string>(list: readonly { id: T; label: string }[], id: T) => list.find((x) => x.id === id)?.label ?? id;

/** Bodyweight only on its own; otherwise the ticked kit. Nothing ticked reads as bodyweight. */
export function cleanKit(v: unknown): KitId[] {
  const picked = [...new Set((Array.isArray(v) ? v : []).map(String).filter((k) => KIT.some((x) => x.id === k)))] as KitId[];
  const real = picked.filter((k) => k !== 'bodyweight');
  return real.length ? KIT.map((k) => k.id as KitId).filter((k) => (real as KitId[]).includes(k)) : ['bodyweight'];
}

/** Whatever was posted, as valid answers. Never throws. */
export function cleanAnswers(input: unknown): BuildAnswers {
  const s = (input ?? {}) as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
  return {
    goal: oneOf(s.goal, GOALS, 'general-fitness'),
    style: oneOf(s.style, STYLES, 'full-body'),
    kit: cleanKit(s.kit),
    experience: oneOf(s.experience, EXPERIENCE, 'beginner'),
    daysPerWeek: clamp(s.daysPerWeek, 2, 6, 3),
    minutes: (MINUTES as readonly number[]).includes(Number(s.minutes)) ? Number(s.minutes) : 30,
    avoidAreas: [...new Set(list(s.avoidAreas).filter((a) => AREAS.some((x) => x.id === a)))] as AreaId[],
    weeks: (WEEKS as readonly number[]).includes(Number(s.weeks)) ? Number(s.weeks) : 8,
  };
}

/** A plain-English line per answer, for the review screen. */
export function describeAnswers(a: BuildAnswers) {
  return {
    goal: label(GOALS, a.goal),
    style: label(STYLES, a.style),
    intensity: label(EXPERIENCE, a.experience),
    kit: a.kit.map((k) => label(KIT, k)).join(', '),
    minutes: `${a.minutes} min`,
    days: `${a.daysPerWeek}× per week`,
  };
}

// ── What an exercise needs, and what it loads ───────────────────────────────

const has = (list: string[] | undefined, re: RegExp) => (list ?? []).some((x) => re.test(String(x)));

// Movements that need nothing but a floor. An exercise counts as bodyweight
// only when its NAME is one of these: the library's equipment tag alone is
// not trusted, because an entry tagged "bodyweight" (or left untagged) can
// still need a bench, a bar or a pair of dumbbells, and a member who said
// "no equipment" was being given exactly those.
const FLOOR_ONLY = /push.?up|press.?up|plank|crunch|sit.?up|burpee|mountain climber|jumping jack|star jump|squat jump|jump squat|tuck jump|high knee|butt kick|bear crawl|crab walk|inchworm|bird.?dog|dead.?bug|superman|hollow|v.?up|flutter kick|scissor kick|bicycle|leg raise|knee raise|heel touch|toe touch|russian twist|glute bridge|hip bridge|fire hydrant|donkey kick|wall sit|skater|lunge|air squat|bodyweight squat|prisoner squat|sumo squat|pistol squat|cossack|calf raise|pike|handstand|shadow box|sprawl|frog jump|broad jump|shoulder tap|side bend|good morning stretch|cat.?cow|world.?s greatest|downward dog/i;
/** Needs something to stand on, sit on or lean on. */
const NEEDS_BENCH = /bulgarian|step.?up|box|bench|hip thrust|incline|decline|seated|elevated|deficit|tricep dip|chair|preacher/i;
/** Needs something to hang from or hold between. */
const NEEDS_BAR = /pull.?up|chin.?up|hang|toes.?to.?bar|muscle.?up|inverted row|\bdips?\b|parallel bars|rings|trx|suspension/i;
/** Ordinarily done with dumbbells when the name says no more. */
const DUMBBELL_MOVE = /lateral raise|front raise|rear delt|reverse fly|\bfly\b|flye|curl|hammer|kickback|overhead extension|tricep extension|skull|goblet|shrug|farmer|pullover|arnold|shoulder press|chest press|floor press|renegade|thruster|weighted|romanian|rdl|stiff.?leg|row/i;
const WEIGHTED = /weighted|loaded|with (a )?(plate|vest|weight)|holding/i;

/**
 * What an exercise needs, as alternatives: it can be done if ANY one of the
 * returned kit lists is fully owned. [] inside means "nothing". When nothing
 * says what it needs, it needs a gym ("machines"): left out is the safe
 * mistake, and the reason a member who ticked "bodyweight only" was given a
 * Bulgarian split squat before.
 */
export function kitOptions(e: LibraryExercise): KitId[][] {
  const name = e.name.toLowerCase();
  const eq = (e.equipment ?? []).map((x) => String(x).toLowerCase()).filter((x) => x && !/body|none|no equipment|mat\b|floor/.test(x));
  const all = `${name} ${eq.join(' ')}`;
  if (/machine|cable|smith|pulldown|leg press|pec deck|hack squat|leg extension|leg curl|hamstring curl|lat pull|assisted|treadmill|rower|rowing machine|elliptical|stair|bike|sled|landmine|trap bar|ez.?bar|abductor|adductor|\bt.?bar\b|kettlebell|medicine ball/.test(all)) return [['machines']];
  if (/band/.test(all)) return [['bands']];
  if (/dumbbell|\bdb\b/.test(name)) return [['dumbbells']];
  if (/barbell|\bbar\b|rack|plate|bench press|deadlift|back squat|front squat|overhead press|military press|clean|snatch|good morning/.test(all)) return [['barbell']];
  // Something to hang from: a pull-up bar comes with a barbell rack or a gym.
  if (NEEDS_BAR.test(name)) return [['barbell'], ['machines']];
  // Classic free-weight moves: dumbbells, a barbell or a cable all do them.
  if (/dumbbell/.test(all) || WEIGHTED.test(name) || DUMBBELL_MOVE.test(name)) return [['dumbbells'], ['barbell'], ['machines']];
  // A bench, box or step: part of any kit beyond bodyweight.
  if (/bench/.test(all) || NEEDS_BENCH.test(name)) return [['dumbbells'], ['barbell'], ['machines']];
  if (eq.length) return [['machines']];
  return FLOOR_ONLY.test(name) ? [[]] : [['machines']];
}

/** Can this member do it with what they ticked? */
export function kitAllows(e: LibraryExercise, kit: KitId[]): boolean {
  const own = new Set<KitId>(kit.filter((k) => k !== 'bodyweight'));
  return kitOptions(e).some((need) => need.every((k) => own.has(k)));
}

/**
 * Does this exercise put load through the area? Deliberately broad: when in
 * doubt an exercise is counted as loading it and left out. A program that is
 * too cautious is a nuisance; one that is not cautious enough is an injury.
 */
/** Leg-machine names that share a word with arm work ("leg press", "leg curl"); taken out before an upper-body check. */
const legOnly = (n: string) => n.replace(/\b(leg|calf|hamstring|hip|glute|seated leg|lying leg)\s+(press|curl|extension|raise)s?\b/gi, ' ');

/** Elbow, wrist and hand: anything gripped, pushed, pulled or leant on. */
const armLoaded = (n: string, e: LibraryExercise) => has(e.muscleGroups, /tricep|bicep|forearm|arm|chest|pec|shoulder|delt|lat|back|grip/i)
    || /curl|extension|press|push.?up|dip|pull.?up|chin|row|pulldown|plank|carry|hang|deadlift|clean|snatch|swing|skull|kickback|handstand|burpee|bear|crawl|wall ball|battle rope|mountain climber|fly|raise|shrug/i.test(legOnly(n));

const LOADS: Record<AreaId, (name: string, e: LibraryExercise) => boolean> = {
  shoulder: (n, e) => has(e.muscleGroups, /shoulder|delt|chest|pec|lat|back|trap|tricep|bicep|arm|rotator/i)
    || /press|raise|fly|flye|dip|pull.?up|chin|pulldown|row|push.?up|overhead|handstand|snatch|clean|jerk|upright|face pull|plank|burpee|bear|crawl|hang|swing|thruster|carry|shrug|pullover|curl|extension|kickback|skull|get.?up|wall ball|battle rope|mountain climber/i.test(legOnly(n)),
  elbow: (n, e) => armLoaded(n, e),
  wrist: (n, e) => armLoaded(n, e),
  neck: (n, e) => has(e.muscleGroups, /neck|trap/i)
    || /shrug|neck|upright row|overhead|behind the|headstand|handstand|wrestler|sit.?up|crunch|back squat|good morning|snatch|jerk|clean|farmer|carry|deadlift|rack pull/i.test(n),
  'lower-back': (n, e) => has(e.muscleGroups, /lower back|erector|lumbar|spinal/i)
    || /deadlift|good morning|bent|row|squat|hyperextension|back extension|clean|snatch|swing|rdl|romanian|superman|overhead press|military|standing press|thruster|sit.?up|russian twist|leg raise|toes to bar|burpee|carry|farmer|jefferson|rack pull|hip thrust|kettlebell|rowing|t.?bar|jump|sprint|run/i.test(n),
  hip: (n, e) => has(e.muscleGroups, /glute|hip|hamstring|quad|leg|adductor|abductor|groin/i)
    || /squat|lunge|deadlift|hip|leg|step|bridge|thrust|jump|run|sprint|swing|clean|snatch|burpee|skater|kick|climb|bike|cycl|row|sled|stair|pistol|good morning|rdl|romanian|mountain climber|carry/i.test(n),
  knee: (n, e) => has(e.muscleGroups, /quad|hamstring|leg|calf|calves|glute/i)
    || /squat|lunge|leg|step|jump|run|sprint|box|burpee|skater|pistol|deadlift|clean|snatch|thruster|wall ball|sled|bike|cycl|stair|climb|skip|rope|kneel|hip thrust|bridge|swing|carry/i.test(n),
  ankle: (n, e) => has(e.muscleGroups, /calf|calves|ankle|foot|shin/i)
    || /calf|jump|run|sprint|skip|rope|box|burpee|lunge|squat|step|skater|sled|stair|climb|carry|deadlift|clean|snatch|thruster|wall ball|swing|pistol|walk|hop|bound/i.test(n),
};

/** Whether a lift loads a body area, by its name and (when known) its muscle group. */
export function loadsArea(area: AreaId, name: string, muscleGroup?: string): boolean {
  return LOADS[area](name, { name, muscleGroups: muscleGroup ? [muscleGroup] : [] } as LibraryExercise);
}

/** The library exercises this member may be given: kit they have, nothing through an area they flagged. */
export function candidateExercises<T extends LibraryExercise>(library: T[], a: BuildAnswers): T[] {
  const seen = new Set<string>();
  return library.filter((e) => {
    const name = String(e?.name ?? '').trim();
    const key = exerciseKey(name);
    if (name.length < 2 || !key || seen.has(key)) return false;
    if (!kitAllows(e, a.kit)) return false;
    if (a.avoidAreas.some((area) => LOADS[area](name, e))) return false;
    seen.add(key);
    return true;
  });
}

/** Builds a member may make in one calendar month (their own calendar). Staff are not held to it. */
export const MONTHLY_BUILDS = 2;
/** The usage bucket for the month containing `localDate` (YYYY-MM-DD). */
export function monthKey(localDate: string): string {
  return /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(localDate) ? `month-${localDate.slice(0, 7)}` : 'month-unknown';
}

/** Fewer than this and the model has nothing to build a week from. */
export const MIN_CANDIDATES = 10;

// ── Limits ──────────────────────────────────────────────────────────────────

/** Working limits for this member. The prompt states them; `sanitizeAiProgram` enforces them. */
export function limitsFor(a: BuildAnswers) {
  // About eight minutes an exercise with its sets and rest; never fewer than two.
  const perSession = a.minutes <= 20 ? 3 : a.minutes <= 30 ? 4 : a.minutes <= 45 ? 5 : a.minutes <= 60 ? 6 : 8;
  const maxExercises = a.experience === 'beginner' ? Math.min(perSession, 6) : perSession;
  return {
    maxExercises,
    minExercises: Math.min(3, maxExercises - (a.minutes <= 15 ? 1 : 0)),
    maxSets: a.minutes <= 15 ? 2 : a.experience === 'beginner' ? 3 : a.experience === 'intermediate' ? 4 : 5,
    minSets: 2,
    // Beginners stay out of very low reps: heavy singles and triples are a
    // skill, and the wrong place to start.
    minReps: a.experience === 'beginner' ? 8 : a.goal === 'strength' ? 3 : 5,
    maxReps: a.goal === 'endurance' ? 25 : 20,
    minRest: 30,
    maxRest: a.goal === 'strength' ? 240 : a.goal === 'endurance' ? 90 : 150,
  };
}

const STYLE_BRIEF: Record<StyleId, string> = {
  'full-body': 'every major muscle group across the week, evenly',
  'upper-body': 'most sessions and sets go to chest, back, shoulders and arms; keep one short lower-body session a week when there are 3 or more days, for balance',
  'lower-body': 'most sessions and sets go to quads, hamstrings, glutes and calves; keep one short upper-body session a week when there are 3 or more days, for balance',
  core: 'full-body sessions, each one finishing with 2-3 core exercises (abs, obliques, anti-rotation)',
};

const GOAL_BRIEF: Record<GoalId, string> = {
  'build-muscle': 'Hypertrophy: mostly 8-12 reps, 60-90s rest, 10-20 hard sets per muscle group a week.',
  'lose-fat': 'Fat loss while keeping muscle: 8-15 reps, 45-75s rest, big compound lifts, keep sessions moving.',
  strength: 'Strength: the main lifts first at lower reps with long rest (120-240s), then accessories at 6-10 reps.',
  endurance: 'Muscular endurance: 12-20+ reps, short rest (30-60s), circuits of compound moves.',
  'general-fitness': 'General activity: balanced, approachable work, 10-15 reps, 60-90s rest, nothing extreme.',
};

/** The instruction sent to the model. `candidates` is the only vocabulary it may use for exercise names. */
export function buildPrompt(a: BuildAnswers, candidates: LibraryExercise[]): string {
  const L = limitsFor(a);
  const menu = candidates.map((e) => `- ${e.name}${e.muscleGroups?.length ? ` [${e.muscleGroups.slice(0, 3).join(', ')}]` : ''}`).join('\n');
  const avoided = a.avoidAreas.map((id) => AREAS.find((x) => x.id === id)?.label).filter(Boolean).join(', ');
  return `You are a certified strength and conditioning coach writing ONE training week that will be repeated for ${a.weeks} weeks.

THE PERSON
- Goal: ${GOALS.find((g) => g.id === a.goal)!.label}. ${GOAL_BRIEF[a.goal]}
- Experience: ${a.experience}.
- Trains ${a.daysPerWeek} days a week, about ${a.minutes} minutes a session.
- Equipment: ${a.kit.map((k) => label(KIT, k)).join(', ')}. The menu below already contains only what this allows.
- Workout style: ${label(STYLES, a.style)} (${STYLE_BRIEF[a.style]})
${avoided ? `- Areas already removed from the menu below because they must not be trained: ${avoided}. Do not look for substitutes that load them.` : ''}

THE MENU: you may ONLY use these exercises, spelled exactly as written. Anything else is discarded.
${menu}

RETURN strictly this JSON and nothing else:
{
  "name": "Short program name, max 40 characters, no weekday names",
  "schedule": [
    { "label": "e.g. Upper Body · Push", "isRest": false, "exercises": [ { "name": "<exactly from the menu>", "sets": <number>, "reps": "<number or range like 8-10>", "restSeconds": <number> } ] }
  ]
}

RULES
- "schedule" has EXACTLY 7 entries, Monday first. EXACTLY ${a.daysPerWeek} are training days; the others are { "label": "Rest", "isRest": true, "exercises": [] }.
- Spread rest days through the week${a.daysPerWeek <= 5 ? '; never more than 3 training days in a row' : ''}.
- Never train chest, back or legs hard on back-to-back days, and the week repeats, so Sunday is followed by Monday. "Hard" means two or more exercises for that area in a day, or half the day's sets.
- Each training day: ${L.minExercises} to ${L.maxExercises} exercises, compound lifts first, isolation after. No exercise twice in one day.
- Sets: ${L.minSets} to ${L.maxSets}. Reps: ${L.minReps} to ${L.maxReps}. Rest: ${L.minRest} to ${L.maxRest} seconds.
- Across the whole week, chest, back and legs each get no more than ${WEEKLY_SET_CAP[a.experience]} sets in total (an exercise counts for every one of those areas it works). With many training days, use fewer exercises and sets per day for an area rather than going over.
- ${a.style === 'full-body' ? `Pick the split that suits ${a.daysPerWeek} days (2-3: full body; 4: upper/lower; 5-6: push/pull/legs or similar).` : `Follow the workout style above for the split.`} Use only what the menu allows; if it has nothing for a body area, leave that area out rather than inventing one.
- Labels describe the session ("Lower Body · Quad Focus"), never a weekday.
- ${a.experience === 'beginner' ? 'Beginner: simple, stable movements; no advanced or highly technical lifts; leave reps in reserve.' : 'Train each muscle group about twice a week where the days allow.'}`;
}

// ── Checking what came back ─────────────────────────────────────────────────

export interface SanitizedProgram {
  value: CustomProgramInput;
  /** Reasons this cannot be shown as is. Empty means usable. */
  problems: string[];
  /** Exercises the model named that are not on the menu (dropped). */
  dropped: string[];
  /** True when sessions were repeated to reach the days asked for. */
  repeated: boolean;
}

/**
 * Turns the model's answer into a personal program, keeping only menu
 * exercises and forcing every number into this member's limits. Nothing the
 * model wrote is trusted: not the names, the counts or the shape.
 */
/** The rest day whose neighbours rest most, so added sessions spread out (never 4 training days in a row when avoidable). */
function bestRestSlot(schedule: CustomDay[], allowed: (i: number) => boolean = () => true): number {
  let best = -1, bestScore = -1;
  schedule.forEach((d, i) => {
    if (!d.isRest || !allowed(i)) return;
    const prev = schedule[(i + 6) % 7], next = schedule[(i + 1) % 7];
    const score = (prev.isRest ? 1 : 0) + (next.isRest ? 1 : 0);
    if (score > bestScore) { best = i; bestScore = score; }
  });
  return best;
}

// ── Is the week any good? ───────────────────────────────────────────────────

export type Region = 'chest' | 'back' | 'shoulders' | 'arms' | 'legs' | 'core';
const MAJOR: Region[] = ['chest', 'back', 'legs'];

/** The areas an exercise works, from the library's muscle groups and its name. */
export function regionsFor(name: string, muscleGroups: string[] = []): Region[] {
  const t = `${name} ${muscleGroups.join(' ')}`.toLowerCase();
  const r = new Set<Region>();
  if (/chest|pec|bench press|push.?up|press.?up|fly|flye|dip/.test(t)) r.add('chest');
  // "Back squat" and "back extension" are not back training in this sense.
  if (/back|lat|row|pull.?up|chin.?up|pulldown|deadlift|trap|rhomboid/.test(t.replace(/back (squat|extension)s?/g, ''))) r.add('back');
  if (/shoulder|delt|overhead|military|lateral raise|front raise|arnold|pike|face pull/.test(t)) r.add('shoulders');
  if (/bicep|tricep|curl|extension(?!.*leg)|skull|kickback|arm/.test(t) && !/leg extension/.test(t)) r.add('arms');
  if (/leg|quad|hamstring|glute|calf|calves|squat|lunge|step.?up|hip thrust|bridge|rdl|romanian|deadlift|split squat|leg press|wall sit/.test(t)) r.add('legs');
  if (/core|ab|oblique|plank|crunch|sit.?up|dead.?bug|hollow|leg raise|knee raise|russian twist|mountain climber|bird.?dog|v.?up/.test(t)) r.add('core');
  return [...r];
}

type RegionOf = (exerciseName: string) => Region[];
function regionLookup(candidates: LibraryExercise[]): RegionOf {
  const m = new Map<string, Region[]>();
  for (const c of candidates) m.set(c.name, regionsFor(c.name, c.muscleGroups));
  return (n) => m.get(n) ?? regionsFor(n);
}

/** Major areas a day trains hard: two or more exercises, or at least half its sets. */
function heavyAreas(day: CustomDay, regionsOf: RegionOf): Set<Region> {
  const total = day.exercises.reduce((x, e) => x + e.sets, 0) || 1;
  const out = new Set<Region>();
  for (const area of MAJOR) {
    const hits = day.exercises.filter((e) => regionsOf(e.name).includes(area));
    if (hits.length >= 2 || hits.reduce((x, e) => x + e.sets, 0) / total >= 0.5) out.add(area);
  }
  return out;
}

/** Would `day` at index i sit next to a session that trains the same major area hard? The week repeats, so Sunday is next to Monday. */
function clashesWithNeighbours(schedule: CustomDay[], i: number, day: CustomDay, regionsOf: RegionOf): boolean {
  const mine = heavyAreas(day, regionsOf);
  return [schedule[(i + 6) % 7], schedule[(i + 1) % 7]].some((n) => !n.isRest && [...heavyAreas(n, regionsOf)].some((x) => mine.has(x)));
}

/** Hard sets a major area may take in a week, by experience (common coaching ranges). */
const WEEKLY_SET_CAP: Record<ExperienceId, number> = { beginner: 14, intermediate: 20, advanced: 26 };

/**
 * Brings each major area's weekly sets down to the cap for this level, by
 * taking work away only: first a set at a time from the exercise with the
 * most sets (never below the minimum), then, if that is not enough, whole
 * exercises from days that have more than the minimum. The model was
 * refusing whole weeks over a set or two; a coach would trim, not start over.
 * What cannot be trimmed within the limits is left for the checks to report.
 */
export function trimToWeeklyCap(schedule: CustomDay[], regionsOf: RegionOf, a: BuildAnswers): void {
  const L = limitsFor(a), cap = WEEKLY_SET_CAP[a.experience];
  const inArea = (e: CustomExercise, area: Region) => regionsOf(e.name).includes(area);
  for (const area of MAJOR) {
    for (let guard = 0; guard < 500; guard++) {
      const days = schedule.filter((d) => !d.isRest);
      const total = days.reduce((x, d) => x + d.exercises.filter((e) => inArea(e, area)).reduce((y, e) => y + e.sets, 0), 0);
      if (total <= cap) break;
      let big: CustomExercise | null = null;
      for (const d of days) for (const e of d.exercises) if (inArea(e, area) && e.sets > L.minSets && (!big || e.sets > big.sets)) big = e;
      if (big) { big.sets--; continue; }
      // Every set is already at the minimum: drop the last exercise for this
      // area from the day that has the most of it and can spare one.
      const spare = days.filter((d) => d.exercises.length > L.minExercises && d.exercises.some((e) => inArea(e, area)))
        .sort((x, y) => y.exercises.filter((e) => inArea(e, area)).length - x.exercises.filter((e) => inArea(e, area)).length)[0];
      if (!spare) break;
      let last = -1;
      spare.exercises.forEach((e, i) => { if (inArea(e, area)) last = i; });
      spare.exercises.splice(last, 1);
    }
  }
}

/**
 * Puts the week's sessions in an order where no major area is trained hard on
 * back-to-back days (Sunday into Monday included), when such an order exists.
 * Only the order changes: the same sessions, on the same training days, with
 * the rest days where they were. The model was refusing whole weeks because
 * two sessions sat next to each other; a coach would swap them.
 * If no order works the week is left as it is for the checks to report.
 */
export function reorderForRecovery(schedule: CustomDay[], regionsOf: RegionOf): void {
  const slots = schedule.map((d, i) => (d.isRest ? -1 : i)).filter((i) => i >= 0);
  if (slots.length < 2) return;
  const sessions = slots.map((i) => schedule[i]);
  const heavy = sessions.map((d) => heavyAreas(d, regionsOf));
  const clash = (x: number, y: number) => [...heavy[x]].some((r) => heavy[y].has(r));
  /** Is slot index k the day straight after slot index j? */
  const adjacent = (j: number, k: number) => (slots[j] + 1) % 7 === slots[k];
  const order: number[] = [];
  const used = new Array(sessions.length).fill(false);
  const place = (k: number): boolean => {
    if (k === slots.length) return !(adjacent(k - 1, 0) && clash(order[k - 1], order[0]));
    // The session the model put here is tried first, so a sound week is untouched.
    for (const c of [k, ...sessions.map((_, i) => i).filter((i) => i !== k)]) {
      if (used[c] || (k > 0 && adjacent(k - 1, k) && clash(order[k - 1], c))) continue;
      used[c] = true; order.push(c);
      if (place(k + 1)) return true;
      used[c] = false; order.pop();
    }
    return false;
  };
  if (place(0)) slots.forEach((slot, k) => { schedule[slot] = sessions[order[k]]; });
}

/**
 * What is wrong with the week as training, whoever wrote it (the model or the
 * repeat fallback). Empty means it holds up.
 */
export function weekQualityProblems(schedule: CustomDay[], regionsOf: RegionOf, a: BuildAnswers, candidates: LibraryExercise[]): string[] {
  const out: string[] = [];
  const train = schedule.map((d, i) => ({ d, i })).filter(({ d }) => !d.isRest);
  // 1. Recovery: the same major area hard on back-to-back days (Sunday → Monday included).
  for (const { d, i } of train) {
    const next = schedule[(i + 1) % 7];
    if (next.isRest || (i === 6 && train.length < 2)) continue;
    const shared = [...heavyAreas(d, regionsOf)].filter((x) => heavyAreas(next, regionsOf).has(x));
    if (shared.length) out.push(`${DAY_NAMES[i]} and ${DAY_NAMES[(i + 1) % 7]} both train ${shared.join(' and ')} hard, with no day to recover.`);
  }
  // 2. Volume: hard sets per major area per week, within what this level recovers from.
  const cap = WEEKLY_SET_CAP[a.experience];
  for (const area of MAJOR) {
    const sets = train.reduce((x, { d }) => x + d.exercises.filter((e) => regionsOf(e.name).includes(area)).reduce((y, e) => y + e.sets, 0), 0);
    if (sets > cap) out.push(`${area} gets ${sets} sets a week; ${cap} is the most for ${a.experience} level.`);
  }
  // 3. Balance: every major area the member can train (the menu has it) is trained at least once a week.
  const available = new Set(candidates.flatMap((c) => regionsFor(c.name, c.muscleGroups)));
  const trained = new Set(train.flatMap(({ d }) => d.exercises.flatMap((e) => regionsOf(e.name))));
  for (const area of MAJOR) if (available.has(area) && !trained.has(area)) out.push(`Nothing trains ${area} all week.`);
  // 4. Variety: at four or more days, not one session over and over.
  if (train.length >= 4 && new Set(train.map(({ d }) => d.exercises.map((e) => e.name).sort().join('|'))).size < 2) out.push('Every training day is the same session.');
  return out;
}

export function sanitizeAiProgram(raw: unknown, candidates: LibraryExercise[], a: BuildAnswers): SanitizedProgram {
  const L = limitsFor(a);
  const byKey = new Map<string, string>();
  for (const c of candidates) for (const n of [c.name, ...(c.aliases ?? [])]) { const k = exerciseKey(n); if (k && !byKey.has(k)) byKey.set(k, c.name); }

  const src = (raw ?? {}) as { name?: unknown; schedule?: unknown };
  const days = Array.isArray(src.schedule) ? src.schedule : [];
  const dropped: string[] = [];
  const problems: string[] = [];
  let training = 0;

  const schedule: CustomDay[] = DAY_NAMES.map((_, i) => {
    const d = (days[i] ?? {}) as { label?: unknown; isRest?: unknown; exercises?: unknown };
    const list = Array.isArray(d.exercises) ? d.exercises : [];
    const used = new Set<string>();
    const exercises: CustomExercise[] = [];
    for (const item of list) {
      const e = (item ?? {}) as { name?: unknown; sets?: unknown; reps?: unknown; restSeconds?: unknown };
      const real = byKey.get(exerciseKey(e.name));
      if (!real) { if (e.name) dropped.push(String(e.name).slice(0, 60)); continue; }
      if (used.has(real) || exercises.length >= L.maxExercises) continue;
      used.add(real);
      const r = readReps(e.reps);
      const lo = clamp(r.reps, L.minReps, L.maxReps, Math.max(L.minReps, 10));
      const hi = r.repsMax ? clamp(r.repsMax, lo, Math.min(L.maxReps + 5, 25), lo) : 0;
      exercises.push({
        name: real,
        sets: clamp(e.sets, L.minSets, L.maxSets, 3),
        reps: lo,
        ...(hi > lo ? { repsMax: hi } : {}),
        restSeconds: clamp(e.restSeconds, L.minRest, L.maxRest, 75),
      });
    }
    // More training days than asked for: the extra ones become rest.
    const isRest = d.isRest === true || exercises.length === 0 || training >= a.daysPerWeek;
    if (isRest) return { label: 'Rest', isRest: true, exercises: [] };
    training++;
    // Two real exercises is a short session, not a broken one; one is.
    if (exercises.length < Math.min(2, L.minExercises)) problems.push(`${DAY_NAMES[i]} came back with only ${exercises.length} usable exercise.`);
    const label = String(d.label ?? '').replace(/\s+/g, ' ').replace(/\b(mon|tues|wednes|thurs|fri|satur|sun)day\b[\s:·-]*/gi, '').trim().slice(0, 30);
    return { label: label || 'Workout', isRest: false, exercises };
  });

  // Fewer training days than asked (the model wrote too few, or a day lost
  // every exercise to the checks above): repeat the sessions it did write, in
  // order, on the emptiest rest days, as any coach would ("A, B, A, B, A").
  // The days are real, checked sessions, so this never adds anything new.
  // A repeat only goes where neither neighbour hits the same major area hard,
  // so it always gets recovery; if no such day is left, the build is refused
  // (and retried) rather than padded.
  const regionsOf = regionLookup(candidates);
  let repeated = false;
  if (training > 0 && training < a.daysPerWeek) {
    const sessions = schedule.filter((d) => !d.isRest);
    let k = 0, tries = 0;
    while (training < a.daysPerWeek && tries < sessions.length * 7) {
      tries++;
      const src = sessions[k++ % sessions.length];
      const slot = bestRestSlot(schedule, (i) => !clashesWithNeighbours(schedule, i, src, regionsOf));
      if (slot < 0) continue;
      schedule[slot] = { label: src.label, isRest: false, exercises: src.exercises.map((e) => ({ ...e })) };
      training++; repeated = true;
    }
  }
  if (training < a.daysPerWeek) problems.push(`Only ${training} of ${a.daysPerWeek} training days could be built with enough recovery between them.`);
  // A week is judged on how it trains, not on how many days it has.
  if (training > 0) { trimToWeeklyCap(schedule, regionsOf, a); reorderForRecovery(schedule, regionsOf); problems.push(...weekQualityProblems(schedule, regionsOf, a, candidates)); }
  const name = String(src.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) || `My ${GOALS.find((g) => g.id === a.goal)!.label.toLowerCase()} plan`;
  return { value: { name, weeks: a.weeks, schedule }, problems, dropped, repeated };
}
