/**
 * How high the water stands in the droplet for a share of the daily goal.
 *
 * The droplet is wide at the bottom and thin at the top, so a level measured
 * by height would look nearly full at half the goal. These are the heights
 * (in the drawing's own units, 116 = bottom, 4 = tip) at which the droplet
 * holds 0%, 10% ... 100% of its area, so half the goal looks half full.
 */
const LEVELS = [116, 102.6, 94, 86.4, 79, 71.7, 64, 55.9, 46.5, 34.7, 4];

export function waterShare(ml: number, goalMl: number): number {
  if (!(goalMl > 0) || !(ml > 0)) return 0;
  return Math.min(1, ml / goalMl);
}

export function waterLevelY(share: number): number {
  const s = Math.max(0, Math.min(1, Number.isFinite(share) ? share : 0)) * 10;
  const i = Math.min(9, Math.floor(s));
  return LEVELS[i] + (LEVELS[i + 1] - LEVELS[i]) * (s - i);
}
