import type { FitnessGoal } from '@/types';

/**
 * The goal for a visitor who came from a program's own page and so was never
 * asked for one. The goal sets their calorie target, so it follows what they
 * say they want to weigh, not the program's tag: someone who wants to lose
 * 10 kg on a strength-tagged program must not be handed a surplus.
 * `fromProgram` is the goal the program's tag maps to; it only breaks ties.
 */
export function goalFromWeight(currentKg: number, targetKg: number, fromProgram: FitnessGoal): FitnessGoal {
  if (!Number.isFinite(currentKg) || !Number.isFinite(targetKg) || currentKg <= 0 || targetKg <= 0) return fromProgram;
  const diff = targetKg - currentKg;
  if (diff <= -1.5) return 'lose-fat';
  if (diff >= 1.5) return fromProgram === 'strength' ? 'strength' : 'build-muscle';
  return fromProgram === 'military-prep' ? 'military-prep' : 'recomposition';
}
