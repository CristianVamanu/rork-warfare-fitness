import { describe, it, expect } from 'vitest';
import { watchCardioWorkouts, isCardioWorkoutType } from './watchCardio';
import { combatStats, FULL } from './combatStats';
import type { HealthDaySummary } from './native/health';

const NOW = Date.parse('2026-12-08T20:00:00');
const day = (date: string, workouts: HealthDaySummary['workouts']): HealthDaySummary => ({ date, source: 'healthkit', workouts });

describe('watch cardio', () => {
  it('knows cardio types from strength and recovery ones', () => {
    for (const t of ['running', 'cycling', 'walking', 'swimming', 'highIntensityIntervalTraining', 'rowing', 'hiking', 'Stair Climbing', 'jumpRope']) expect(isCardioWorkoutType(t)).toBe(true);
    for (const t of ['traditionalStrengthTraining', 'functionalStrengthTraining', 'yoga', 'pilates', 'flexibility', 'other', 'weightlifting', undefined]) expect(isCardioWorkoutType(t)).toBe(false);
  });

  it('a watch run scores cardio where the in-app log alone scored none', () => {
    const lift = { completedAt: Date.parse('2026-12-07T18:00:00'), duration: 60, exercises: [{ name: 'Bench Press', sets: [{ completed: true }] }] };
    expect(combatStats([lift], NOW).cardio.value).toBe(0);
    const watch = watchCardioWorkouts([day('2026-12-06', [{ type: 'running', minutes: 45, start: '2026-12-06T07:00:00' }])], [lift]);
    expect(watch).toHaveLength(1);
    const s = combatStats([lift, ...watch], NOW);
    expect(s.cardio.value).toBe(Math.round((45 / (FULL.cardioMinutesPerWeek * 2.5)) * 100));
    expect(s.strength.value).toBe(combatStats([lift], NOW).strength.value); // sets untouched
  });

  it('leaves out a watch workout that overlaps an in-app session, and strength-type ones', () => {
    const session = { completedAt: Date.parse('2026-12-07T18:00:00'), duration: 60, exercises: [] };
    const watch = watchCardioWorkouts([day('2026-12-07', [
      { type: 'running', minutes: 20, start: '2026-12-07T17:20:00' },                    // inside the session
      { type: 'traditionalStrengthTraining', minutes: 55, start: '2026-12-07T09:00:00' }, // not cardio
      { type: 'cycling', minutes: 30, start: '2026-12-07T07:00:00' },                    // counts
    ])], [session]);
    expect(watch.map((w) => w.cardioMinutes)).toEqual([30]);
  });

  it('without a start time, counts only on days with no in-app session; caps a runaway recording', () => {
    const session = { completedAt: Date.parse('2026-12-07T18:00:00'), duration: 60, exercises: [] };
    const watch = watchCardioWorkouts([
      day('2026-12-07', [{ type: 'running', minutes: 30 }]),
      day('2026-12-05', [{ type: 'running', minutes: 900 }]),
    ], [session]);
    expect(watch.map((w) => w.cardioMinutes)).toEqual([300]);
  });
});
