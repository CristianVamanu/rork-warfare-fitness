import { describe, it, expect } from 'vitest';
import { suggest, increment, roundLoad } from './progression';

const sets = (w: number, ...reps: number[]) => reps.map((r) => ({ weight: w, reps: r }));

describe('progression', () => {
  it('adds weight when every set hit the target', () => {
    const s = suggest('Barbell Bench Press', 5, [sets(80, 5, 5, 6)], 'kg')!;
    expect(s).toMatchObject({ kind: 'increase', weight: 82.5, reps: 5 });
    expect(suggest('Back Squat', 5, [sets(100, 5, 5, 5)], 'kg')!.weight).toBe(105);
    expect(suggest('Dumbbell Curl', 10, [sets(14, 10, 10)], 'kg')!.weight).toBe(16);
    expect(suggest('Bench Press', 5, [sets(185, 5, 5)], 'lbs')!.weight).toBe(190);
  });

  it('repeats the weight and asks for one more rep when close', () => {
    const s = suggest('Overhead Press', 8, [sets(50, 8, 7, 6)], 'kg')!;
    expect(s).toMatchObject({ kind: 'repeat', weight: 50, reps: 7 });
  });

  it('deloads about 10% after two short sessions at the same weight', () => {
    const s = suggest('Bench Press', 8, [sets(90, 5, 5, 4), sets(90, 6, 6, 5)], 'kg')!;
    expect(s).toMatchObject({ kind: 'deload', weight: 80 });
  });

  it('does not deload after one bad day', () => {
    expect(suggest('Bench Press', 8, [sets(90, 5, 5, 4), sets(87.5, 8, 8, 8)], 'kg')!.kind).toBe('repeat');
  });

  it('never adds weight on a recovery session', () => {
    expect(suggest('Bench Press', 5, [sets(80, 5, 5, 5)], 'kg', { recovery: true })).toMatchObject({ kind: 'hold', weight: 80 });
  });

  it('judges the top working weight, ignoring warm-ups', () => {
    const s = suggest('Deadlift', 5, [[{ weight: 60, reps: 5 }, { weight: 140, reps: 5 }, { weight: 140, reps: 5 }]], 'kg')!;
    expect(s).toMatchObject({ kind: 'increase', weight: 145, lastWeight: 140 });
  });

  it('returns null without history', () => {
    expect(suggest('Bench Press', 5, [], 'kg')).toBeNull();
    expect(suggest('Bench Press', 5, [[]], 'kg')).toBeNull();
  });

  it('increments and rounding follow the kit', () => {
    expect(increment('Leg Press', 'kg')).toBe(5);
    expect(increment('Lateral Raise', 'lbs')).toBe(5);
    expect(roundLoad(81, 'Bench Press', 'kg')).toBe(80);
    expect(roundLoad(15, 'Dumbbell Row', 'kg')).toBe(16);
  });
});

import { e1rm, planFor, suggestFromHistory, memberStep } from './progression';
import { exerciseHistory } from './exerciseHistory';

describe('progression: effort, trend, time off, per-set plan', () => {
  const rated = (w: number, rir: number, ...reps: number[]) => reps.map((r) => ({ weight: w, reps: r, rir }));

  it('adds two steps when every set had 3+ reps in reserve', () => {
    expect(suggest('Bench Press', 5, [rated(80, 3, 5, 5, 5)], 'kg')).toMatchObject({ kind: 'increase', weight: 85 });
    expect(suggest('Bench Press', 5, [rated(80, 1, 5, 5, 5)], 'kg')).toMatchObject({ kind: 'increase', weight: 82.5 });
  });

  it('does not call stopping early with reps in reserve a stall', () => {
    expect(suggest('Bench Press', 8, [rated(90, 4, 5, 5, 4), sets(90, 6, 6, 5)], 'kg')!.kind).toBe('repeat');
  });

  it('deloads after four sessions stuck at one weight', () => {
    const near = sets(90, 7, 7, 6);
    expect(suggest('Bench Press', 8, [near, near, near, near], 'kg')).toMatchObject({ kind: 'deload', weight: 80 });
    expect(suggest('Bench Press', 8, [near, near, near], 'kg')!.kind).toBe('repeat');
    // Reps climbing session to session is progress, not a plateau.
    expect(suggest('Bench Press', 8, [sets(90, 7, 7, 7), sets(90, 7, 6, 6), sets(90, 6, 6, 5), sets(90, 5, 5, 5)], 'kg')!.kind).toBe('repeat');
    expect(suggest('Bench Press', 8, [near, near, near, sets(87.5, 8, 8, 8)], 'kg')!.kind).toBe('repeat');
  });

  it('comes back lighter after time off', () => {
    const done = [sets(100, 5, 5, 5)];
    expect(suggest('Back Squat', 5, done, 'kg', { daysSinceLast: 13 })).toMatchObject({ kind: 'increase', weight: 105 });
    expect(suggest('Back Squat', 5, done, 'kg', { daysSinceLast: 21 })).toMatchObject({ kind: 'deload', weight: 90 });
    expect(suggest('Back Squat', 5, done, 'kg', { daysSinceLast: 40 })).toMatchObject({ kind: 'deload', weight: 85 });
    expect(suggest('Back Squat', 5, done, 'kg', { daysSinceLast: 40, recovery: true })).toMatchObject({ kind: 'hold', weight: 100 });
  });

  it('converts through estimated 1RM when the rep range changed', () => {
    expect(e1rm(100, 5)).toBeCloseTo(116.67, 1);
    expect(e1rm(100, 1)).toBe(100);
    const up = suggest('Bench Press', 5, [sets(60, 12, 12, 12)], 'kg')!;
    expect(up.kind).toBe('increase');
    expect(up.weight).toBe(67.5);
    // "8-12" programs carry a target of 8: reaching 12 is a normal step up.
    expect(suggest('Bench Press', 8, [sets(100, 12, 12, 12)], 'kg')).toMatchObject({ kind: 'increase', weight: 102.5 });
    const down = suggest('Bench Press', 12, [sets(100, 5, 5, 5)], 'kg')!;
    expect(down.kind).toBe('deload');
    expect(down.weight).toBe(82.5);
  });

  it("uses the member's own smallest jump", () => {
    expect(suggest('Bench Press', 5, [sets(80, 5, 5)], 'kg', { step: 1 })!.weight).toBe(81);
    expect(suggest('Back Squat', 5, [sets(100, 5, 5)], 'kg', { step: 1 })!.weight).toBe(102);
    expect(suggest('Dumbbell Curl', 10, [sets(14, 10, 10)], 'kg', { step: 2.5 })!.weight).toBe(17.5);
    expect(suggest('Bench Press', 5, [sets(80, 5, 5)], 'kg', { step: -3 })!.weight).toBe(82.5);
    expect(memberStep(1, 'kg')).toBe(1);
    expect(memberStep(1, 'lbs')).toBeUndefined();
    expect(memberStep(null, 'kg')).toBeUndefined();
  });

  it('plans each set: ramp-up stays, top moves, back-off keeps its share', () => {
    const s = suggest('Deadlift', 5, [[{ weight: 60, reps: 5 }, { weight: 140, reps: 5 }, { weight: 140, reps: 5 }, { weight: 112, reps: 8 }]], 'kg')!;
    expect(planFor(s, 0)).toEqual({ weight: 60, reps: 5, lastWeight: 60, lastReps: 5 });
    expect(planFor(s, 1)).toMatchObject({ weight: 145, reps: 5, lastWeight: 140 });
    expect(planFor(s, 3)).toMatchObject({ weight: 115, reps: 8, lastWeight: 112 });
    expect(planFor(s, 9)).toEqual(planFor(s, 3));
    // Coming back lighter never leaves a ramp-up set above the new top weight.
    const back = suggest('Deadlift', 5, [[{ weight: 130, reps: 5 }, { weight: 140, reps: 5 }]], 'kg', { daysSinceLast: 40 })!;
    expect(back.weight).toBe(120);
    expect(planFor(back, 0).weight).toBe(120);
    // Straight sets: every line is the same as the headline.
    const flat = suggest('Bench Press', 5, [sets(80, 5, 5, 6)], 'kg')!;
    expect(planFor(flat, 0)).toMatchObject({ weight: 82.5, reps: 5, lastWeight: 80, lastReps: 5 });
    expect(planFor(flat, 2)).toMatchObject({ weight: 82.5, lastReps: 6 });
  });

  it('reads history from logged workouts and dates the gap', () => {
    const at = (iso: string) => ({ toDate: () => new Date(iso) });
    const workouts = [
      { completedAt: at('2026-03-01T10:00:00Z'), exercises: [{ name: 'Bench Presses', sets: [
        { weight: 80, reps: 5, completed: true, rir: 2 }, { weight: 80, reps: 5, completed: true }, { weight: 80, reps: 3, completed: false }, { weight: 0, reps: 10, completed: true },
      ] }] },
      { completedAt: at('2026-02-20T10:00:00Z'), exercises: [{ name: 'Squat', sets: [{ weight: 100, reps: 5, completed: true }] }] },
      { completedAt: at('2026-02-10T10:00:00Z'), exercises: [{ name: 'Barbell Bench Press', sets: [{ weight: 77.5, reps: 5, completed: true }] }] },
    ];
    const h = exerciseHistory(workouts, 'Bench Press');
    expect(h).toHaveLength(2);
    expect(h[0].sets).toEqual([{ weight: 80, reps: 5, rir: 2 }, { weight: 80, reps: 5 }]);
    expect(exerciseHistory(workouts, 'Bench Press', 1)).toHaveLength(1);
    expect(exerciseHistory([{ exercises: 'broken' }, {}], 'Bench Press')).toEqual([]);
    expect(suggestFromHistory('Bench Press', 5, h, 'kg', {}, new Date('2026-03-04T10:00:00Z'))).toMatchObject({ kind: 'increase', weight: 82.5 });
    expect(suggestFromHistory('Bench Press', 5, h, 'kg', {}, new Date('2026-03-25T10:00:00Z'))).toMatchObject({ kind: 'deload', weight: 72.5 });
    expect(suggestFromHistory('Bench Press', 5, [], 'kg')).toBeNull();
  });
});
