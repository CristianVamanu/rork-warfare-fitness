import { demoKit } from './demo3d/find';

interface SetLike { weight: number; reps: number; status: string; warmup?: boolean; suggestion?: { weight: number; reps: number } }

/** What the weight slider opens on when nothing is known about the lift: near an empty-ish bar, not at zero. */
export function guessWeight(name: string, unit: string, kit: string[] = demoKit(name)): number {
  const n = name.toLowerCase();
  const has = (re: RegExp, k: RegExp) => (kit.length ? kit.some((x) => k.test(x)) : re.test(n));
  const lbs = unit === 'lbs';
  if (has(/ez.?bar/, /^EZ Bar$/)) return lbs ? 45 : 20;
  if (has(/barbell|barebell|smith|trap bar|landmine|machine|leg press|bench press|deadlift/, /^(Barbell|Smith Machine|Trap Bar|Machine)$/)) return lbs ? 95 : 40;
  if (has(/landmine/, /^Landmine$/)) return lbs ? 45 : 20;
  if (has(/dumbbell|dumbell|kettlebell|cable|pulldown|pushdown/, /^(Dumbbell|Kettlebell|Cable|Medicine Ball)$/)) return lbs ? 25 : 10;
  return 0;
}

/**
 * The weight (and reps, when planned) a set opens with: the weight the last
 * set was really done with, else today's target from the last session, else
 * a guess by equipment.
 */
export function startFor(name: string, sets: SetLike[], i: number, unit: string): { weight: number; reps?: number; guess?: boolean } {
  const mine = sets[i].suggestion;
  const j = sets.slice(0, i).map((s) => s.status === 'completed' && !s.warmup).lastIndexOf(true);
  if (j >= 0 && !sets[i].warmup) {
    const done = sets[j];
    // Followed the plan so far: the plan's next line (it may differ per set).
    if (mine && done.suggestion?.weight === done.weight) return { weight: mine.weight, reps: mine.reps };
    return { weight: done.weight };
  }
  if (mine) return { weight: mine.weight, reps: mine.reps };
  return { weight: guessWeight(name, unit), guess: true };
}
