import { describe, expect, it } from 'vitest';
import { kitOf, usesPlates } from './kit';

describe('kitOf', () => {
  it.each([
    ['Kettlebell Deadlift', 'kettlebell'], ['Dumbbell Russian Twist', 'dumbbell'], ['Bench Press', 'barbell'], ['Barbell Rows', 'barbell'],
    ['Lat Pulldown', 'cable'], ['Cable Pec Fly', 'cable'], ['Mid-Back Row Machine', 'machine'], ['Push-Ups', 'body'], ['Jump Rope', 'body'], ['Smith Machine Squat', 'machine'], ['Something Nobody Knows', 'body'],
  ])('%s: %s', (name, kit) => expect(kitOf(name)).toBe(kit));

  it('offers plates only where a bar is loaded', () => {
    expect(['Bench Press', 'Smith Machine Squat', 'Kettlebell Deadlift', 'Lat Pulldown'].map(usesPlates)).toEqual([true, true, false, false]);
  });
});
