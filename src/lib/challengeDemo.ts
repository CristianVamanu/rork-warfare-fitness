/**
 * What a daily challenge pack needs besides its number: the 3D demo of the
 * exercise, and for a pack counted in time, how long its timer runs. Pure.
 */
import type { ChallengeTask } from '@/types';
import { findDemo, type Demo } from './demo3d/find';

/** Challenges are done with no kit, so these plain names mean the bodyweight exercise (the library's own "Squats" is the barbell one). */
const BODYWEIGHT: [RegExp, string][] = [[/^(air |body ?weight )?squats?$/i, 'Bodyweight Squat'], [/^(body ?weight |alternating )*lunges?$/i, 'Forward Lunge']];

export function packDemo(title: string): Demo | null {
  // "100 Push-Ups a Day" is about push-ups.
  const name = title.trim().replace(/^\d[\d,.]*\s*(x|×)?\s*/i, '').replace(/\s+(a|per|every)\s+day$/i, '').trim();
  return name ? findDemo(BODYWEIGHT.find(([re]) => re.test(name))?.[1] ?? name) : null;
}

/** Seconds on the clock for a pack counted in time; null when it is reps or a tick. */
export const timerSeconds = (t: Pick<ChallengeTask, 'unit'>, target: number | null): number | null =>
  target == null || target <= 0 ? null : t.unit === 'seconds' ? target : t.unit === 'minutes' ? target * 60 : null;

/** 45 → "45", 90 → "1:30". */
export const clock = (s: number) => (s < 60 ? String(s) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
