/**
 * The one place that says what the muscle regions of the body figure are: their
 * number in the muscle maps (public/progress/figure-*-muscles.png) and the
 * muscle each one counts towards in the recovery data. On screen every region
 * is natural skin until its muscle is selected, then it is SELECT_COLOUR.
 *
 * A region is what is painted; a muscle is what is tracked. Abdominals and
 * obliques are two regions of the tracked muscle "core". Everything that draws or picks a muscle
 * reads this table, so the two figures and every view stay consistent.
 */
import type { Muscle } from './muscleRecovery';

export interface MuscleRegion {
  /** Number stored in the baked map. 0 is "not a muscle" (skin, hands, feet, head, cloth). */
  id: number;
  key: string;
  label: string;
  muscle: Muscle;
}

export const MUSCLE_REGIONS: readonly MuscleRegion[] = [
  { id: 1, key: 'chest', label: 'Chest', muscle: 'chest' },
  { id: 2, key: 'lats', label: 'Lats', muscle: 'back' },
  { id: 3, key: 'shoulders', label: 'Shoulders', muscle: 'shoulders' },
  { id: 4, key: 'biceps', label: 'Biceps', muscle: 'biceps' },
  { id: 5, key: 'triceps', label: 'Triceps', muscle: 'triceps' },
  { id: 6, key: 'forearms', label: 'Forearms', muscle: 'forearms' },
  { id: 7, key: 'traps', label: 'Traps', muscle: 'traps' },
  { id: 8, key: 'abdominals', label: 'Abdominals', muscle: 'core' },
  { id: 9, key: 'glutes', label: 'Glutes', muscle: 'glutes' },
  { id: 10, key: 'quadriceps', label: 'Quadriceps', muscle: 'quads' },
  { id: 11, key: 'hamstrings', label: 'Hamstrings', muscle: 'hamstrings' },
  { id: 12, key: 'calves', label: 'Calves', muscle: 'calves' },
  { id: 13, key: 'obliques', label: 'Obliques', muscle: 'core' },
];

/** The highlight for a muscle the member tapped: the brand amber. */
export const SELECT_COLOUR = '#F5A623';
/** The step between region ids in the map image. */
export const REGION_ID_STEP = 16;

export const regionById = (id: number): MuscleRegion | undefined => MUSCLE_REGIONS.find((r) => r.id === id);
/** The tracked muscle under a region number, or null for "not a muscle". */
export const muscleOfRegion = (id: number): Muscle | null => regionById(id)?.muscle ?? null;
export const regionsOfMuscle = (m: Muscle): MuscleRegion[] => MUSCLE_REGIONS.filter((r) => r.muscle === m);

export const hexToRgb = (hex: string): [number, number, number] => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
