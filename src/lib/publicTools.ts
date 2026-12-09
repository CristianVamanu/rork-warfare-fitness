/**
 * The free public calculators under /tools. One list, read by the hub page,
 * the sitemap and each calculator's "more tools" row, so a new tool cannot be
 * added in one place and forgotten in another.
 */
export interface PublicTool { slug: string; name: string; blurb: string }

export const PUBLIC_TOOLS: PublicTool[] = [
  {
    slug: 'calorie-calculator',
    name: 'Calorie & Macro Calculator',
    blurb: 'Your maintenance calories, a daily target for your goal, and protein, carbs and fat in grams.',
  },
  {
    slug: 'one-rep-max-calculator',
    name: 'One-Rep Max Calculator',
    blurb: 'Estimate your 1RM from any set, with the weights to load for every rep range.',
  },
  {
    slug: 'strength-level-calculator',
    name: 'Strength Level Calculator',
    blurb: 'Enter one set and your bodyweight. Get a score out of 1000 and a rank from Recruit to Apex.',
  },
];

/**
 * Estimated one-rep max (Epley). A true single is its own answer, so one rep
 * returns the weight lifted. Reps are capped at 30: past that the formula is
 * not a strength estimate.
 */
export function oneRepMax(weight: number, reps: number): number {
  const r = Math.floor(reps);
  if (!(weight > 0) || !(r >= 1)) return 0;
  if (r === 1) return weight;
  return weight * (1 + Math.min(r, 30) / 30);
}

/** The weight that should be good for `reps` reps at a given one-rep max. Inverse of oneRepMax. */
export function loadForReps(max: number, reps: number): number {
  const r = Math.floor(reps);
  if (!(max > 0) || !(r >= 1)) return 0;
  return r === 1 ? max : max / (1 + Math.min(r, 30) / 30);
}

/** Rounds to the nearest loadable step: 2.5 in kg, 5 in lbs. */
export function roundLoad(w: number, unit: 'kg' | 'lbs'): number {
  const step = unit === 'kg' ? 2.5 : 5;
  return Math.round(w / step) * step;
}

export const CM_PER_INCH = 2.54;
export const feetInchesToCm = (ft: number, inch: number) => (ft * 12 + inch) * CM_PER_INCH;
