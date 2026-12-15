import { describe, it, expect } from 'vitest';
import { musclesWorked, muscleStates, readyToTrain } from './muscleRecovery';

const NOW = Date.UTC(2026, 11, 15, 12);
const H = 3_600_000;
const sets = (n: number) => Array.from({ length: n }, () => ({ weight: 50, reps: 8, completed: true }));
const get = (s: ReturnType<typeof muscleStates>, m: string) => s.find((x) => x.muscle === m)!;

describe('musclesWorked', () => {
  it('reads the main muscle from the name', () => {
    expect(musclesWorked('Barbell Bench Press').chest).toBe(1);
    expect(musclesWorked('Lat Pulldown').back).toBe(1);
    expect(musclesWorked('Dumbbell Lateral Raises').shoulders).toBe(1);
    expect(musclesWorked('Barbell Back Squat').quads).toBe(1);
  });
  it('specific names win over general ones', () => {
    expect(musclesWorked('Lying Hamstring Curl')).toEqual({ hamstrings: 1 });
    expect(musclesWorked('Seated Calf Raise')).toEqual({ calves: 1 });
    expect(musclesWorked('Hanging Leg Raise')).toEqual({ core: 1 });
    expect(musclesWorked('Leg Extension')).toEqual({ quads: 1 });
    expect(musclesWorked('Leg Press').quads).toBe(1);
    expect(musclesWorked('Romanian Deadlift').hamstrings).toBe(1);
    expect(musclesWorked('Triceps Rope Pushdowns')).toEqual({ triceps: 1 });
  });
  it('cardio and unknown names work no muscle', () => {
    expect(musclesWorked('Tabata Rowing')).toEqual({});
    expect(musclesWorked('Easy Run')).toEqual({});
    expect(musclesWorked(undefined)).toEqual({});
  });
});

describe('muscleStates', () => {
  it('everything is fresh with no workouts', () => {
    expect(muscleStates([], NOW).every((s) => s.recovery === 100 && s.weeklySets === 0)).toBe(true);
  });
  it('a chest session just now fatigues chest, and less so triceps', () => {
    const s = muscleStates([{ completedAt: new Date(NOW - H), exercises: [{ name: 'Bench Press', sets: sets(5) }, { name: 'Incline Dumbbell Bench Press', sets: sets(5) }] }], NOW);
    expect(get(s, 'chest').recovery).toBeLessThan(10);
    expect(get(s, 'triceps').recovery).toBeGreaterThan(get(s, 'chest').recovery);
    expect(get(s, 'quads').recovery).toBe(100);
    expect(get(s, 'chest').weeklySets).toBe(10);
    expect(get(s, 'triceps').weeklySets).toBe(5);
  });
  it('fatigue fades and is gone after three days', () => {
    const w = (ageH: number) => [{ completedAt: new Date(NOW - ageH * H), exercises: [{ name: 'Back Squat', sets: sets(10) }] }];
    expect(get(muscleStates(w(36), NOW), 'quads').recovery).toBe(50);
    expect(get(muscleStates(w(73), NOW), 'quads').recovery).toBe(100);
    expect(get(muscleStates(w(73), NOW), 'quads').weeklySets).toBe(10);
  });
  it('sets that were not completed do not count', () => {
    const s = muscleStates([{ completedAt: new Date(NOW - H), exercises: [{ name: 'Barbell Curl', sets: [{ weight: 20, reps: 10, completed: false }] }] }], NOW);
    expect(get(s, 'biceps').recovery).toBe(100);
  });
  it('reads Firestore-style timestamps', () => {
    const s = muscleStates([{ completedAt: { seconds: (NOW - H) / 1000 }, exercises: [{ name: 'Pull-Up', sets: sets(4) }] }], NOW);
    expect(get(s, 'back').recovery).toBeLessThan(100);
  });
});

describe('readyToTrain', () => {
  it('suggests fresh muscles, least recently trained first', () => {
    const s = muscleStates([
      { completedAt: new Date(NOW - 2 * H), exercises: [{ name: 'Bench Press', sets: sets(10) }] },
      { completedAt: new Date(NOW - 100 * H), exercises: [{ name: 'Back Squat', sets: sets(8) }] },
    ], NOW);
    const ready = readyToTrain(s, 12).map((x) => x.muscle);
    expect(ready).not.toContain('chest');
    expect(ready).toContain('quads');
    expect(ready.indexOf('back')).toBeLessThan(ready.indexOf('quads'));
  });
});

describe('freshInHours', () => {
  it('is 0 for an untrained muscle and counts down for a trained one', () => {
    const now = Date.UTC(2026, 0, 10);
    const sets = Array.from({ length: 10 }, () => ({ reps: 8, completed: true }));
    const st = muscleStates([{ completedAt: new Date(now - 12 * 3_600_000), exercises: [{ name: 'Barbell Bench Press', sets }] }], now);
    const chest = st.find((s) => s.muscle === 'chest')!;
    expect(st.find((s) => s.muscle === 'calves')!.freshInHours).toBe(0);
    // 10 sets, 72 h window: fresh at 85% means 15% fatigue left, i.e. about 61 h after the session.
    expect(chest.freshInHours).toBeGreaterThanOrEqual(49);
    expect(chest.freshInHours).toBeLessThanOrEqual(50);
  });
});
