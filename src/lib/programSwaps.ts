/**
 * "Make it yours": a member's lasting exercise swaps inside a program.
 *
 * The program itself is never copied or edited. A swap is a small note on the
 * member's own account (users/{uid}.programSwaps[programId][key of the
 * original]) and is laid over the program each time it is opened, so the name,
 * weeks, days and progress stay those of the program, an admin's edits still
 * arrive, and removing the note brings the original back. Pure, unit-tested.
 */
import type { Exercise, Program, ProgramDay } from '@/types';
import { exerciseKey } from './exerciseName';
import { movementPattern, swapKitTier } from './exerciseSwap';
import { getScheduleForWeek, stripWeekdayPrefix } from './programs';
import { isCardioName, isTimedHold } from './timedHold';

export interface ProgramSwap { from: string; name: string; videoUrl?: string }
/** exerciseKey(original name) -> what to do instead. */
export type SwapMap = Record<string, ProgramSwap>;

interface LibraryEntry { name: string; aliases?: string[]; muscleGroups?: string[]; equipment?: string[]; videoUrl?: string }
export interface VideoSwap { name: string; videoUrl: string; sets: number; reps: number | string }

const TEST = /\btests?\b|\btesting\b|time trial|\b1\s?rm\b|\bmax\b|max(imum)? effort|benchmark|assessment|\bamrap\b|\bemom\b|ladder|gauntlet|circuit|of choice/i;
/** Work that IS the program (runs, rucks, carries, holds, intervals, tests) is not offered for a lasting swap. */
export function isSwappable(ex: Exercise): boolean {
  if (ex.isHiit || ex.isCardio || isTimedHold(ex) || isCardioName(ex.name)) return false;
  if (/\d\s*(m|km|mi|miles?|metres?|meters?|yards?|yd)\b/i.test(String(ex.reps))) return false;
  // "to failure", "max in 40s": there is no number to carry over to another lift.
  if (!Number.isFinite(parseInt(String(ex.reps), 10))) return false;
  return !TEST.test(ex.name) && !!groupOf(ex.name) && !!exerciseKey(ex.name);
}

/**
 * The lifts offered, per movement, best known first. Written by hand on
 * purpose: the library holds near-duplicates, cut-off names and skill lifts,
 * and a swap that lasts the whole program has to be one a coach would pick.
 * `lib` is the entry in the exercise library whose video is shown when its
 * name differs. A lift whose video is not in the library is not offered.
 */
interface Lift { name: string; lib?: string; kit: 0 | 1 | 2; side?: boolean; hard?: boolean }
const L = (name: string, kit: 0 | 1 | 2, lib?: string, flag?: 'side' | 'hard'): Lift => ({ name, kit, ...(lib ? { lib } : {}), ...(flag ? { [flag]: true } : {}) });
const GROUPS: Record<string, Lift[]> = {
  'chest press': [L('Barbell Bench Press', 2), L('Dumbbell Bench Press', 1), L('Machine Chest Press', 2, 'Lever Chest Press'), L('Push-Up', 0, 'Push Ups'), L('Decline Bench Press', 2), L('Kettlebell Floor Press', 1, 'Kettlebell Lying On Floor Chest Press'), L('Incline Push-Up', 0, 'Incline Push Ups'), L('Wide-Grip Push-Up', 0, 'Wide Grip Push Ups'), L('Diamond Push-Up', 0, 'Diamond Push Up')],
  'incline press': [L('Barbell Incline Bench Press', 2), L('Dumbbell Incline Bench Press', 1), L('Incline Machine Press', 2, 'Lever Incline Hammer Chest Press'), L('Kettlebell Incline Bench Press', 1)],
  'chest fly': [L('Cable Fly', 2, 'Cable Flyes'), L('Dumbbell Fly', 1), L('Pec Deck', 2, 'Lever Pec Deck Fly'), L('Dumbbell Incline Fly', 1), L('Kettlebell Fly', 1)],
  dips: [L('Dips', 0, undefined, 'hard'), L('Barbell Close-Grip Bench Press', 2, 'Barbell Close Grip Bench Press'), L('Diamond Push-Up', 0, 'Diamond Push Up'), L('Bench Dip', 0, 'Tricep Dips on Bench'), L('Dumbbell Close-Grip Press', 1, 'Dumbbell Close Grip Press')],
  triceps: [L('Triceps Pushdown', 2, 'Cable Triceps Pushdown'), L('Triceps Rope Pushdown', 2, 'Triceps Rope Pushdowns'), L('Overhead Cable Extension', 2, 'Cable Overhead Triceps Extension (Rope Attachment)'), L('Seated Dumbbell Triceps Extension', 1, 'Dumbbell Seated Triceps Extension'), L('Skull Crusher', 2, 'Skull Crushers'), L('Lying Dumbbell Triceps Extension', 1, 'Dumbbell Lying Triceps Extension'), L('Bench Dip', 0, 'Tricep Dips on Bench'), L('Diamond Push-Up', 0, 'Diamond Push Up')],
  hamstrings: [L('Lying Leg Curl', 2, 'Lever Lying Leg Curl'), L('Seated Leg Curl', 2), L('Kneeling Leg Curl', 2, 'Lever Kneeling Leg Curl', 'side'), L('Dumbbell Romanian Deadlift', 1)],
  biceps: [L('Barbell Curl', 2, 'Barebell Curl'), L('Dumbbell Curl', 1, 'Dumbbell Biceps Curl'), L('Hammer Curl', 1), L('Cable Curl', 2), L('EZ-Bar Preacher Curl', 2, 'Ez Barbell Preacher Curl'), L('Incline Dumbbell Curl', 1, 'Dumbbell Incline Curl')],
  'side delts': [L('Dumbbell Lateral Raise', 1), L('Cable Lateral Raise', 2), L('Machine Lateral Raise', 2, 'Lever Lateral Raise'), L('Seated Lateral Raise', 1, 'Dumbbell Seated Lateral Raise'), L('Kettlebell Lateral Raise', 1)],
  'rear delts': [L('Face Pull', 2, 'Face Pulls'), L('Reverse Pec Deck', 2, 'Lever Seated Reverse Fly'), L('Bent-Over Reverse Fly', 1, 'Bent Over Reverse Flys'), L('Band Face Pull', 1, 'Face Pull with Band'), L('Kettlebell Reverse Fly', 1)],
  calves: [L('Standing Calf Raise', 2, 'Lever Standing Calf Raise'), L('Seated Calf Raise', 2, 'Lever Seated Calf Raise'), L('Leg Press Calf Raise', 2, 'Sled 45 Degree Calf Press'), L('Dumbbell Calf Raise', 1, 'Dumbbell Standing Calf Rise'), L('Single-Leg Calf Raise', 1, 'Dumbbell Single Leg Calf Raise', 'side')],
  quads: [L('Leg Extension', 2, 'Lever Leg Extension'), L('Hack Squat', 2, 'Sled Hack Squat'), L('Goblet Squat', 1), L('Bodyweight Squat', 0, 'Bodyweight Squats')],
  lunge: [L('Reverse Lunge', 0, 'Reverse Lunges'), L('Dumbbell Lunge', 1, 'Dumbell Lunge', 'side'), L('Bulgarian Split Squat', 0, undefined, 'side'), L('Lunge', 0, 'Lunges'), L('Split Squat', 0, 'Split Squats', 'side'), L('Kettlebell Step-Up', 1, 'Kettlebell Step Up', 'side')],
  swing: [L('Kettlebell Swing', 1), L('One-Arm Kettlebell Swing', 1, 'Kettlebell One Arm Swing', 'side'), L('Kettlebell Romanian Deadlift', 1), L('Dumbbell Romanian Deadlift', 1)],
  glutes: [L('Barbell Hip Thrust', 2), L('Dumbbell Hip Thrust', 1), L('Glute Bridge', 0), L('Romanian Deadlift', 2), L('Kettlebell Romanian Deadlift', 1)],
  hinge: [L('Romanian Deadlift', 2), L('Deadlift', 2), L('Dumbbell Romanian Deadlift', 1), L('Kettlebell Deadlift', 1), L('Barbell Hip Thrust', 2), L('Dumbbell Deadlift', 1), L('Back Extension', 2, 'Lever Back Extension'), L('Glute Bridge', 0)],
  squat: [L('Barbell Back Squat', 2, 'Barbell Back Squats'), L('Barbell Front Squat', 2), L('Goblet Squat', 1), L('Hack Squat', 2, 'Sled Hack Squat'), L('Machine Leg Press', 2, 'Lever Horizontal Leg Press'), L('Dumbbell Squat', 1, 'Dumbbell Squats'), L('Kettlebell Front Squat', 1), L('Bodyweight Squat', 0, 'Bodyweight Squats')],
  'vertical pull': [L('Lat Pulldown', 2, 'Lateral Pulldown'), L('Pull-Up', 0, 'Pull Ups', 'hard'), L('Chin-Up', 0, 'Chin Ups', 'hard'), L('Reverse-Grip Pulldown', 2, 'Reverse Grip Machine Lat Pull Down'), L('Inverted Row', 0, 'Inverted Rows')],
  row: [L('Seated Cable Row', 2, 'Cable Seated Row'), L('Dumbbell Row', 1, undefined, 'side'), L('Bent-Over Row', 2, 'Bent Over Row'), L('T-Bar Row', 2, 'Lever T Bar Row'), L('Incline Dumbbell Row', 1, 'Dumbbell Incline Row'), L('Kettlebell Bent-Over Row', 1, 'Kettlebell Bent Over Row'), L('Inverted Row', 0, 'Inverted Rows')],
  'overhead press': [L('Dumbbell Shoulder Press', 1), L('Military Press', 2), L('Machine Shoulder Press', 2, 'Seated Machine Shoulder Press'), L('Arnold Press', 1, 'Dumbbell Arnold Press'), L('Smith Machine Shoulder Press', 2, 'Smith Seated Shoulder Press'), L('Kettlebell Shoulder Press', 1, 'Kettlebell Seated Shoulder Press'), L('Pike Push-Up', 0, 'Pike Push-ups')],
  core: [L('Bicycle Crunch', 0), L('Dead Bug', 0, 'Dead Bugs'), L('Lying Leg Raise', 0), L('Crunch', 0, 'Crunch Floor'), L('Sit-Up', 0, 'Sit Ups'), L('Cable Crunch', 2, 'Cable Kneeling Crunch'), L('Flutter Kicks', 0), L('Russian Twist', 0, 'Russian Twists')],
};
const BY_NAME = new Map(Object.values(GROUPS).flat().map((l) => [exerciseKey(l.name), l]));

/** The movement a lift belongs to, or null when nothing here can stand in for it. */
function groupOf(name: string): string | null {
  if (/thruster|clean|snatch|jerk|burpee|carr(y|ies)|turkish|jump|box|plyo|explosive/i.test(name)) return null;
  if (/\bdips?\b|close.?grip.*(bench|press)|jm press/i.test(name)) return 'dips';
  if (/hip thrust|glute bridge/i.test(name)) return 'glutes';
  const p = movementPattern(name);
  return p && GROUPS[p] ? p : null;
}

const BODYWEIGHT = /push.?up|pull.?up|chin.?up|\bdips?\b|body.?weight|sissy|pistol|inverted|crunch|sit.?up|leg raise|knee raise|flutter|scissor|jack.?knife|v.?up|dead bug|mountain climber|russian twist|(walking|reverse|lateral|side|forward) lunge|^lunges?$|split squats?$|step.?up|^glute bridge/i;
const LOADED = /weighted|barbell|dumbbell|kettlebell|cable|machine|smith|\bdb\b|\bkb\b/i;
function kitOf(name: string): 0 | 1 | 2 {
  const known = BY_NAME.get(exerciseKey(name));
  if (known) return known.kit;
  if (BODYWEIGHT.test(name) && !LOADED.test(name)) return 0;
  return Math.max(1, swapKitTier(name)) as 1 | 2;
}
const isHard = (name: string) => BY_NAME.get(exerciseKey(name))?.hard ?? (/pull.?up|chin.?up|\bdips?\b/i.test(name) && !/bench|chair|assisted|machine|band/i.test(name));
const isSided = (name: string) => BY_NAME.get(exerciseKey(name))?.side ?? /single|one.?(arm|leg)|1.?(arm|leg)|lunge|split squat|step.?up|alternat|dumbbell row/i.test(name);
const SIDED_TEXT = /each|per (side|leg|arm)|\/\s*(side|leg|arm)/i;

/** The prescription for the new lift: the program's own, changed only where the lift makes it wrong. */
export function repsFor(original: Exercise, newName: string): number | string {
  const text = String(original.reps).trim();
  const n = parseInt(text, 10);
  if (!Number.isFinite(n)) return original.reps;
  const from = kitOf(original.name), to = kitOf(newName);
  let reps: number | string = original.reps;
  // A pull-up is not a lighter pulldown: twelve clean ones is another exercise.
  if (isHard(newName)) { if (n > 8 && !isHard(original.name)) reps = 8; else if (n < 8 && from > 0) reps = 8; }
  // Five heavy squats are not five bodyweight squats.
  else if (to === 0 && from > 0 && n < 12) reps = 12;
  // Triples and fives are written for a barbell.
  else if (to === 1 && from === 2 && n < 6) reps = 8;
  if (isSided(newName) && !isSided(original.name) && !SIDED_TEXT.test(text)) return `${reps} each side`;
  if (!isSided(newName) && SIDED_TEXT.test(String(reps))) return /^\d+\s*[-–]\s*\d+/.exec(text)?.[0] ?? n;
  return reps;
}

// The library spells some names "Barebell" and "Dumbell".
const libKey = (n: string) => exerciseKey(n.replace(/barebell/gi, 'Barbell').replace(/dumbell/gi, 'Dumbbell'));

/**
 * "Dumbbell Curl" for "Seated Dumbbell Curls": the program's own lift under a
 * plainer name, not a swap. Only compared within the same kit, so a push-up
 * still stands in for a diamond push-up and a barbell lift for its dumbbell one.
 */
const words = (n: string) => n.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/flye/g, 'fly').split(/[^a-z0-9]+/)
  .map((w) => w.replace(/(?<=[a-z]{3})(?<!s)s$/, '')).filter((w) => w && !['bench', 'bicep', 'machine', 'leg'].includes(w));
function sameLift(original: string, l: Lift): boolean {
  if (l.kit === 0) return l.name === 'Dips' && !/weighted/i.test(original) && /\bdips?\b/i.test(original);
  const have = new Set(words(original));
  return kitOf(original) === l.kit && words(l.name).every((w) => have.has(w));
}

/** Two names for one lift: "Incline Dumbbell Press" and "Dumbbell Incline Bench Press". */
export function sameWords(a: string, b: string): boolean {
  const x = new Set(words(a)), y = new Set(words(b));
  return kitOf(a) === kitOf(b) && x.size === y.size && [...x].every((w) => y.has(w));
}

/**
 * A demo for a program lift the library has only under a plainer name: "Standing
 * Dumbbell Lateral Raises" shows the lateral raise. Anything that would make it
 * a different picture (incline, one arm, reverse) gets no clip instead.
 */
const SMALL = new Set(['standing', 'seated', 'chest', 'focus', 'slow', 'heavy', 'light', 'strict']);
function plainClip(name: string, clip: (lift: Lift) => string | undefined): string | undefined {
  const group = groupOf(name);
  if (!group) return undefined;
  for (const l of GROUPS[group]) {
    if (!sameLift(name, l)) continue;
    const own = new Set(words(l.name));
    const url = words(name).every((w) => own.has(w) || SMALL.has(w)) ? clip(l) : undefined;
    if (url) return url;
  }
  return undefined;
}

/** Lifts with a demo video that train the same movement as `ex`, best match first. Empty when there is no good one. */
export function videoSwaps(ex: Exercise, library: LibraryEntry[], opts: { equipment?: string; exclude?: Set<string>; max?: number } = {}): VideoSwap[] {
  const group = isSwappable(ex) ? groupOf(ex.name) : null;
  if (!group) return [];
  const clip = new Map<string, string>();
  for (const e of library) if (e.videoUrl) for (const n of [e.name, ...(e.aliases ?? [])]) { const k = libKey(n); if (k && !clip.has(k)) clip.set(k, e.videoUrl); }
  const self = exerciseKey(ex.name);
  const kitLimit = ({ minimal: 0, home: 1, 'full-gym': 2 } as Record<string, number>)[opts.equipment ?? ''] ?? 2;
  const from = kitOf(ex.name), n = parseInt(String(ex.reps), 10);
  const used = new Set([ex.videoUrl, clip.get(self)].filter(Boolean));
  const fits = GROUPS[group]
    .map((l) => ({ l, url: clip.get(libKey(l.lib ?? l.name)) }))
    .filter(({ l, url }) => url && !used.has(url) && l.kit <= kitLimit
      && exerciseKey(l.name) !== self && !sameLift(ex.name, l) && !opts.exclude?.has(exerciseKey(l.name))
      // Twenty-five push-ups do not become twenty-five bench presses.
      && !(from === 0 && l.kit > 0 && n > 15));
  // Stay with the same kind of training first: loaded for loaded, bodyweight for bodyweight.
  const same = (k: number) => (k === 0) === (from === 0);
  return [...fits.filter(({ l }) => same(l.kit)), ...fits.filter(({ l }) => !same(l.kit))]
    .slice(0, opts.max ?? 5)
    .map(({ l, url }) => ({ name: l.name, videoUrl: url!, sets: ex.sets, reps: repsFor(ex, l.name) }));
}

export function swapExercise(ex: Exercise, swap: ProgramSwap): Exercise {
  const { videoUrl: _v, notes, ...rest } = ex;
  void _v;
  const reps = repsFor(ex, swap.name);
  // Form cues and loads are about the old lift, so they go. A superset marker is about the session, so it stays.
  const keep = [
    SIDED_TEXT.test(String(reps)) ? 'Do every rep on one side, then the other.' : '',
    notes && /superset/i.test(notes) ? (/part\s*(2|two)|then rest/i.test(notes) ? 'Superset, part 2, then rest.' : 'Superset: go straight into the next exercise.') : '',
  ].filter(Boolean).join(' ');
  return { ...rest, name: swap.name, reps, swappedFrom: ex.name, programReps: ex.reps, ...(swap.videoUrl ? { videoUrl: swap.videoUrl } : {}), ...(keep ? { notes: keep } : {}) };
}

/** The program as this member trains it. Returns the same object when there is nothing to change. */
export function withSwaps<T extends Program | null | undefined>(program: T, swaps: SwapMap | undefined | null): T {
  if (!program || !swaps || Object.keys(swaps).length === 0) return program;
  const one = (ex: Exercise): Exercise => {
    if (!isSwappable(ex)) return ex;
    const s = swaps[exerciseKey(ex.name)];
    return s?.name ? swapExercise(ex, s) : ex;
  };
  const days = (list?: ProgramDay[]) => list?.map((d) => (d.exercises?.length ? { ...d, exercises: d.exercises.map(one) } : d));
  return {
    ...program,
    ...(program.exercises ? { exercises: program.exercises.map(one) } : {}),
    ...(program.schedule ? { schedule: days(program.schedule) } : {}),
    ...(program.phases ? { phases: program.phases.map((p) => ({ ...p, schedule: days(p.schedule) ?? [] })) } : {}),
  };
}

export interface WeekItem { key: string; name: string; sets: number; reps: number | string; muscle?: string; videoUrl?: string; locked: boolean; options: VideoSwap[] }
export interface WeekDay { label: string; items: WeekItem[] }

/** Week 1 with its possible swaps, for the cards. Rest days are left out. */
export function firstWeek(program: Program, library: LibraryEntry[], equipment?: string): WeekDay[] {
  const week = getScheduleForWeek(program, 1) ?? [{ label: 'Training', isRest: false, exercises: program.exercises ?? [] } as ProgramDay];
  const clip = new Map<string, LibraryEntry>();
  for (const e of library) if (e.videoUrl) for (const n of [e.name, ...(e.aliases ?? [])]) { const k = libKey(n); if (k && !clip.has(k)) clip.set(k, e); }
  // A swap carries through the whole program, so it must not land on a day that already has that lift.
  const all = [...(program.schedule ?? []), ...(program.phases ?? []).flatMap((p) => p.schedule ?? [])];
  const sameDays = (key: string) => {
    const out = new Set<string>();
    for (const d of all) { const ks = (d.exercises ?? []).map((e) => exerciseKey(e.name)); if (ks.includes(key)) ks.forEach((k) => out.add(k)); }
    return out;
  };
  return week.filter((d) => !d.isRest && d.exercises?.length).map((d) => ({
    label: stripWeekdayPrefix(d.label ?? 'Training'),
    // The same lift twice in a week is one decision: the swap covers both.
    items: d.exercises!.map((ex) => {
      const key = exerciseKey(ex.name);
      const lib = clip.get(libKey(ex.name));
      const options = videoSwaps(ex, library, { equipment, exclude: sameDays(key) });
      return {
        key, name: ex.name, sets: ex.sets, reps: ex.reps, muscle: ex.muscleGroup || lib?.muscleGroups?.[0],
        videoUrl: ex.videoUrl || lib?.videoUrl || plainClip(ex.name, (l) => clip.get(libKey(l.lib ?? l.name))?.videoUrl), locked: !isSwappable(ex), options,
      };
    }),
  }));
}
