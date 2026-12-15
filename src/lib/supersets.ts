/**
 * Supersets in a workout session: two or more exercises done back to back,
 * one set of each, with the rest taken only after the last one.
 *
 * A superset is stored as links between neighbours: `links` holds the index
 * of every exercise that is joined to the one after it. Pure functions, so
 * the session page only has to act on the answer.
 */

/** First and last exercise of the superset that `idx` belongs to ([idx, idx] when it is on its own). */
export function supersetRange(links: ReadonlySet<number>, idx: number, count: number): [number, number] {
  let a = idx, b = idx;
  while (a > 0 && links.has(a - 1)) a--;
  while (b < count - 1 && links.has(b)) b++;
  return [a, b];
}

export type SupersetStep =
  /** Straight on to another exercise of the same round: no rest. */
  | { kind: 'next'; to: number }
  /** The round is over: rest, then back to the first exercise that still has sets. */
  | { kind: 'round'; to: number }
  /** Every set of every exercise in the superset is done. */
  | { kind: 'done' };

/**
 * What follows a finished set of exercise `idx`. `hasSetsLeft(j)` must
 * already count that set as done.
 */
export function supersetStep(range: [number, number], idx: number, hasSetsLeft: (j: number) => boolean): SupersetStep {
  for (let j = idx + 1; j <= range[1]; j++) if (hasSetsLeft(j)) return { kind: 'next', to: j };
  for (let j = range[0]; j <= range[1]; j++) if (hasSetsLeft(j)) return { kind: 'round', to: j };
  return { kind: 'done' };
}

/**
 * Supersets a program already describes in its notes ("Superset: go straight
 * into the next exercise"). The second half of a pair says so too ("Superset,
 * part 2, then rest") and must not link onward.
 */
export function detectSupersets(exercises: { notes?: string; timed?: boolean }[]): Set<number> {
  const links = new Set<number>();
  exercises.forEach((ex, i) => {
    const n = ex.notes ?? '';
    if (i >= exercises.length - 1 || ex.timed || exercises[i + 1].timed) return;
    if (/superset/i.test(n) && !/part\s*(2|two)|then rest/i.test(n)) links.add(i);
  });
  return links;
}

/** Flip the link between exercise `idx` and the next one. */
export function toggleSuperset(links: ReadonlySet<number>, idx: number): Set<number> {
  const next = new Set(links);
  if (next.has(idx)) next.delete(idx); else next.add(idx);
  return next;
}
