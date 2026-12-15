import { describe, it, expect } from 'vitest';
import { activeWorkoutKcal } from './workoutEnergy';

describe('activeWorkoutKcal', () => {
  it('is 2.5 kcal per kg per hour: the part of 3.5 METs above rest', () => {
    expect(activeWorkoutKcal(60, 80)).toBe(200);
    expect(activeWorkoutKcal(30, 80)).toBe(100);
    expect(activeWorkoutKcal(45, 60)).toBe(113);
  });
  it('depends on body weight, unlike a flat figure per minute', () => {
    expect(activeWorkoutKcal(60, 100)!).toBeGreaterThan(activeWorkoutKcal(60, 60)!);
  });
  it('gives nothing without a believable body weight or a duration', () => {
    expect(activeWorkoutKcal(60, null)).toBeNull(); expect(activeWorkoutKcal(60, undefined)).toBeNull();
    expect(activeWorkoutKcal(60, 0)).toBeNull(); expect(activeWorkoutKcal(60, 12)).toBeNull(); expect(activeWorkoutKcal(0, 80)).toBeNull();
  });
  it('counts at most three hours of a session left open', () => {
    expect(activeWorkoutKcal(600, 80)).toBe(activeWorkoutKcal(180, 80));
  });
});
