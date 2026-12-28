import { demoKit } from './demo3d/find';

interface SetLike { weight: number; reps: number; status: string; warmup?: boolean; suggestion?: { weight: number; reps: number } }

/**
 * What the weight slider opens on when nothing is known about the lift: a
 * sensible first try, never zero for something that is loaded. Big lifts open
 * at 30-40 kg; arms and shoulders open lighter, where 40 would be too much.
 */
export function guessWeight(name: string, unit: string, kit: string[] = demoKit(name)): number {
  const n = name.toLowerCase();
  const has = (re: RegExp, k: RegExp) => (kit.length ? kit.some((x) => k.test(x)) : re.test(n));
  const pick = (kg: number, lb: number) => (unit === 'lbs' ? lb : kg);
  const raise = /\b(lateral|front|delt|side)\b.*\braise|\bfl(y|ye|ys|yes|ies)\b|rear delt|external rotation|kickback/.test(n);
  const small = raise || (/curl|extension|tricep|skull|upright|wrist|pec deck|pushdown|push down|abduct|adduct|rotation/.test(n) && !/leg|hamstring|back/.test(n));
  if (has(/ez.?bar/, /^EZ Bar$/)) return pick(20, 45);
  if (has(/barbell|barebell|smith|trap bar|machine|leg press|bench press|deadlift/, /^(Barbell|Smith Machine|Trap Bar|Machine)$/) && !has(/^$/, /^Cable$/)) return small ? pick(20, 45) : pick(40, 95);
  if (has(/landmine/, /^Landmine$/)) return pick(20, 45);
  if (has(/cable|pulldown|pushdown/, /^Cable$/)) {
    if (raise) return pick(5, 10);
    return /pulldown|\brows?\b|pull.?through|crunch/.test(n) && !/single|one.?arm|1.?arm|straight.?arm|upright|delt/.test(n) ? pick(30, 65) : pick(15, 35);
  }
  if (has(/kettlebell/, /^Kettlebell$/)) return pick(12, 25);
  if (has(/dumbbell|dumbell/, /^(Dumbbell|Medicine Ball)$/)) return raise ? pick(5, 10) : pick(10, 25);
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
