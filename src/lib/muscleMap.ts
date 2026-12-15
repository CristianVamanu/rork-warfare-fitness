/**
 * The one place that says what the body scan's muscle regions are: their
 * number in the baked map (public/progress/body-*-muscle-ids.png), the muscle
 * each one counts towards in the recovery data, and its colour.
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
  colour: string;
  /** Shown in a quiet neutral colour and never pulses; only an explicit tap highlights it. */
  neutral?: boolean;
}

export const MUSCLE_REGIONS: readonly MuscleRegion[] = [
  { id: 1, key: 'chest', label: 'Chest', muscle: 'chest', colour: '#D97A0C' },
  { id: 2, key: 'lats', label: 'Lats', muscle: 'back', colour: '#CF7E14' },
  { id: 3, key: 'shoulders', label: 'Shoulders', muscle: 'shoulders', colour: '#C9620A' },
  { id: 4, key: 'biceps', label: 'Biceps', muscle: 'biceps', colour: '#2A66B4' },
  { id: 5, key: 'triceps', label: 'Triceps', muscle: 'triceps', colour: '#255CA6' },
  { id: 6, key: 'forearms', label: 'Forearms', muscle: 'forearms', colour: '#1E4F96' },
  { id: 7, key: 'traps', label: 'Traps', muscle: 'traps', colour: '#B05A0C' },
  { id: 8, key: 'abdominals', label: 'Abdominals', muscle: 'core', colour: '#86A9CC' },
  { id: 9, key: 'glutes', label: 'Glutes', muscle: 'glutes', colour: '#262626', neutral: true },
  { id: 10, key: 'quadriceps', label: 'Quadriceps', muscle: 'quads', colour: '#B81C26' },
  { id: 11, key: 'hamstrings', label: 'Hamstrings', muscle: 'hamstrings', colour: '#8E141C' },
  { id: 12, key: 'calves', label: 'Calves', muscle: 'calves', colour: '#5F36BE' },
  { id: 13, key: 'obliques', label: 'Obliques', muscle: 'core', colour: '#6890B8' },
];

/** The highlight for a muscle the member tapped: the brand amber. */
export const SELECT_COLOUR = '#F5A623';
/** Size of the per-region arrays handed to the shader (region ids are below this). */
export const REGION_SLOTS = 16;
/** The step between region ids in the map image's red channel. */
export const REGION_ID_STEP = 16;

export const regionById = (id: number): MuscleRegion | undefined => MUSCLE_REGIONS.find((r) => r.id === id);
/** The tracked muscle under a region number, or null for "not a muscle". */
export const muscleOfRegion = (id: number): Muscle | null => regionById(id)?.muscle ?? null;
export const regionsOfMuscle = (m: Muscle): MuscleRegion[] => MUSCLE_REGIONS.filter((r) => r.muscle === m);

export const hexToRgb = (hex: string): [number, number, number] => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

/** A screen colour as the amount of light the shader works in, so it comes out on screen as the colour that was asked for. */
export const hexToLinear = (hex: string): [number, number, number] => hexToRgb(hex).map((v) => Math.pow(v, 2.2)) as [number, number, number];

/** Flat [r,g,b, r,g,b, …] colours by region number, for the shader. Unused slots are black and never drawn. */
export function regionColourArray(): Float32Array {
  const a = new Float32Array(REGION_SLOTS * 3);
  for (const r of MUSCLE_REGIONS) a.set(hexToLinear(r.colour), r.id * 3);
  return a;
}

/**
 * How strongly each region pulses, 0 to 1, from how fatigued its muscle is.
 * Neutral regions (the glutes) never pulse, whatever the data says.
 */
export function regionPulseArray(fatigue: Partial<Record<Muscle, number>> | undefined): Float32Array {
  const a = new Float32Array(REGION_SLOTS);
  for (const r of MUSCLE_REGIONS) a[r.id] = r.neutral ? 0 : Math.max(0, Math.min(1, fatigue?.[r.muscle] ?? 0));
  return a;
}

/** 1 for every region of the selected muscle, 0 elsewhere. */
export function regionSelectArray(selected: Muscle | null): Float32Array {
  const a = new Float32Array(REGION_SLOTS);
  if (selected) for (const r of MUSCLE_REGIONS) if (r.muscle === selected) a[r.id] = 1;
  return a;
}
