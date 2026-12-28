/**
 * Exercises the 3D library does not have, and what the owner accepted in
 * their place (docs/demo3d-build/accepted.txt). Laid over programs when they
 * are opened, like a member's own swaps; stored programs are not changed.
 */
import type { Exercise, ProgramDay } from '@/types';
import swaps from './demo3d/swaps.json';
import { KETTLEBELL } from './demo3d/kettlebell';
import { demoIdFor } from './demo3d/find';
import { demoKey } from './demo3d/key';
import { exerciseKey } from './exerciseName';

/** old name key -> [3D id, name, and more ids + names for a day that already has the first]. */
const MAP = { ...(swaps as unknown as Record<string, string[]>), ...KETTLEBELL };
const entry = (name: string) => { const k = demoKey(name); return Object.hasOwn(MAP, k) ? MAP[k] : undefined; };

/** The name shown instead of `name`, or undefined when it stays. */
export const replacementFor = (name: string): string | undefined => entry(name)?.[1];
/** Keys a member's saved swap may still have from before the exercise got its new name. */
export const oldSwapKeys = (name: string): string[] => Object.entries(MAP).filter(([, v]) => v.some((n, i) => i % 2 === 1 && n === name)).map(([k]) => exerciseKey(k)).filter((k) => k !== exerciseKey(name));

const SIDED = /single|one.?(arm|leg)|1.?(arm|leg)|lunge|split squat|step.?up|side bend/i;
const EACH = /each|per (side|leg|arm)|\/\s*(side|leg|arm)/i;

/** Kettlebell moves done with both hands: "each arm" makes no sense there. */
const BOTH = /kettlebell (thruster|swing|halo|push press|shrug|romanian|sumo|goblet|floor press|bench press|incline|front raise|row$)|double kettlebell|goblet squat/i;

/** The first choice that is not on the day yet, counting what the exercises before it became. */
function free(ex: Exercise, day: Exercise[], choices: string[]): [string, string] {
  const at = day.indexOf(ex);
  const used = new Set(day.flatMap((e, i) => (e === ex ? [] : !entry(e.name) ? [demoIdFor(e.name)] : i < at ? [houseSwap(e, day).videoUrl?.slice(7)] : [])));
  for (let i = 0; i < choices.length; i += 2) if (!used.has(choices[i])) return [choices[i], choices[i + 1]];
  return [choices[0], choices[1]];
}

export function houseSwap(ex: Exercise, day: Exercise[] = []): Exercise {
  const to = entry(ex.name);
  if (!to) return ex;
  const kettlebell = Object.hasOwn(KETTLEBELL, demoKey(ex.name));
  const taken = !kettlebell && !!to[2] && day.some((e) => e !== ex && sameDemo(e.name, to[1]));
  const [id, name] = kettlebell ? free(ex, day, to) : taken ? [to[2], to[3]] : to;
  const { notes, videoUrl: _v, ...rest } = ex;
  void _v;
  let reps = ex.reps;
  const text = String(reps);
  if (!ex.isCardio && !ex.isHiit && Number.isFinite(parseInt(text, 10))) {
    if (kettlebell && BOTH.test(name) && EACH.test(text)) reps = /^\d+(\s*[-–]\s*\d+)?/.exec(text)?.[0] ?? reps;
    else if (SIDED.test(name) && !SIDED.test(ex.name) && !EACH.test(text)) reps = `${text} each side`;
    else if (!SIDED.test(name) && SIDED.test(ex.name) && EACH.test(text)) reps = /^\d+(\s*[-–]\s*\d+)?/.exec(text)?.[0] ?? reps;
  }
  // Form cues were about the old exercise. A superset is about the session.
  const superset = /superset/i.test(notes ?? '') ? notes!.split(/(?<=[.!?])\s+/).filter((s) => /superset|then rest/i.test(s)).join(' ') : /superset/i.test(ex.name) ? 'Part of a superset.' : '';
  return { ...rest, name, reps, videoUrl: `demo3d:${id}`, ...(superset ? { notes: superset } : {}) };
}

// The names programs use for the two exercises that would come up twice.
const ALIAS: Record<string, string> = { 'face pull with band': 'band high face pull', 'superman hold': 'superman' };
const sameDemo = (a: string, b: string) => (ALIAS[demoKey(a)] ?? demoKey(a)) === demoKey(b);

type Plan = { exercises?: Exercise[]; schedule?: ProgramDay[]; phases?: { schedule: ProgramDay[] }[] };
/** `one` over every exercise of a program; the same object back when nothing changed. */
export function mapExercises<T extends Plan>(program: T, one: (ex: Exercise, day: Exercise[]) => Exercise): T {
  let changed = false;
  const list = (l: Exercise[]) => l.map((e) => { const n = one(e, l); if (n !== e) changed = true; return n; });
  const days = (l: ProgramDay[]) => l.map((d) => (d.exercises?.length ? { ...d, exercises: list(d.exercises) } : d));
  const next = {
    ...program,
    ...(program.exercises ? { exercises: list(program.exercises) } : {}),
    ...(program.schedule ? { schedule: days(program.schedule) } : {}),
    ...(program.phases ? { phases: program.phases.map((p) => ({ ...p, schedule: p.schedule ? days(p.schedule) : [] })) } : {}),
  };
  return changed ? next : program;
}
export const withHouseSwaps = <T extends Plan>(program: T): T => mapExercises(program, houseSwap);
