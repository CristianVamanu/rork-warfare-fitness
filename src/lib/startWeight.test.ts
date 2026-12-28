import { describe, expect, it } from 'vitest';
import { guessWeight, startFor } from './startWeight';

const s = (o: object = {}) => ({ weight: 0, reps: 8, status: 'pending', ...o });
describe('starting weight', () => {
  it('guesses by equipment, never for bodyweight', () => {
    expect(guessWeight('Barbell Bench Press', 'kg')).toBe(40);
    expect(guessWeight('Barbell Bench Press', 'lbs')).toBe(95);
    expect(guessWeight('Dumbbell Lateral Raise', 'kg')).toBe(5);
    expect(guessWeight('Lat Pulldown', 'kg')).toBe(30);
    expect(guessWeight('Mid-Back Row Machine', 'kg')).toBe(40);
    expect(guessWeight('Leg Extension', 'kg')).toBe(40);
    expect(guessWeight('Triceps Rope Pushdowns', 'kg')).toBe(15);
    expect(guessWeight('Barbell Curls', 'kg')).toBe(20);
    expect(guessWeight('Dumbbell Bench Press', 'kg')).toBe(10);
    expect(guessWeight('Push-Up', 'kg')).toBe(0);
    expect(guessWeight('Plank', 'kg')).toBe(0);
  });
  it('uses the plan, then the weight really used', () => {
    const plan = (w: number) => ({ weight: w, reps: 8 });
    expect(startFor('Barbell Bench Press', [s({ suggestion: plan(62.5) })], 0, 'kg')).toEqual({ weight: 62.5, reps: 8 });
    expect(startFor('Barbell Bench Press', [s({ status: 'completed', weight: 50, suggestion: plan(62.5) }), s({ suggestion: plan(60) })], 1, 'kg')).toEqual({ weight: 50 });
    expect(startFor('Barbell Bench Press', [s({ status: 'completed', weight: 62.5, suggestion: plan(62.5) }), s({ suggestion: plan(60) })], 1, 'kg')).toEqual({ weight: 60, reps: 8 });
    expect(startFor('Barbell Bench Press', [s({ status: 'completed', weight: 20, warmup: true }), s()], 1, 'kg')).toEqual({ weight: 40, guess: true });
  });
});
