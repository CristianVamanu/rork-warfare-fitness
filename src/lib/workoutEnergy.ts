/**
 * Active energy for a strength session, for Apple Health.
 *
 * From the Compendium of Physical Activities (Ainsworth et al., 2011 and 2024
 * editions): resistance training, multiple exercises, 8 to 15 repetitions at
 * varied resistance, is 3.5 METs (code 02054). One MET is about 1 kcal per kg
 * of body weight per hour, and is the energy spent at rest. Apple Health's
 * active energy excludes rest, so what is written is the part above rest:
 * (3.5 - 1) x body weight in kg x hours.
 *
 * It is an estimate for a typical session, rests between sets included. With
 * no body weight on record there is nothing to base it on, so the answer is
 * null and nothing is written: no figure is better than an invented one.
 */
export const RESISTANCE_TRAINING_MET = 3.5;

export function activeWorkoutKcal(minutes: number, weightKg: number | null | undefined): number | null {
  if (!(minutes > 0) || !weightKg || !(weightKg >= 30 && weightKg <= 300)) return null;
  // A session left open for hours is not hours of lifting: cap what is counted at three.
  const hours = Math.min(minutes, 180) / 60;
  return Math.round((RESISTANCE_TRAINING_MET - 1) * weightKg * hours);
}
