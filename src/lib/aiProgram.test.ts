import { describe, it, expect } from 'vitest';
import { AREAS, FOCUS, WEEKLY_BUILDS, weekKey, cleanAnswers, candidateExercises, equipmentTier, limitsFor, buildPrompt, sanitizeAiProgram, type BuildAnswers, type LibraryExercise } from './aiProgram';

const LIB: LibraryExercise[] = [
  { name: 'Barbell Bench Press', muscleGroups: ['chest'], equipment: ['barbell'] },
  { name: 'Dumbbell Bench Press', muscleGroups: ['chest'], equipment: ['dumbbell'] },
  { name: 'Dumbbell Shoulder Press', muscleGroups: ['shoulders'], equipment: ['dumbbell'] },
  { name: 'Seated Cable Row', muscleGroups: ['back'], equipment: ['cable'] },
  { name: 'Lat Pulldown', muscleGroups: ['back'], equipment: ['machine'] },
  { name: 'Leg Press', muscleGroups: ['legs'], equipment: ['machine'] },
  { name: 'Leg Extension', muscleGroups: ['quads'], equipment: ['machine'] },
  { name: 'Back Squat', muscleGroups: ['legs'], equipment: ['barbell'] },
  { name: 'Romanian Deadlift', muscleGroups: ['hamstrings'], equipment: ['barbell'] },
  { name: 'Push-Up', muscleGroups: ['chest'], equipment: ['bodyweight'] },
  { name: 'Glute Bridge', muscleGroups: ['glutes'], equipment: ['bodyweight'] },
  { name: 'Dead Bug', muscleGroups: ['core'], equipment: ['bodyweight'] },
  { name: 'Dumbbell Curl', muscleGroups: ['biceps'], equipment: ['dumbbell'] },
  { name: 'Goblet Squat', aliases: ['DB Goblet Squat'], muscleGroups: ['legs'], equipment: ['dumbbell'] },
];
const A = (over: Partial<BuildAnswers> = {}): BuildAnswers => cleanAnswers({ goal: 'build-muscle', experience: 'intermediate', daysPerWeek: 3, minutes: 60, equipment: 'full-gym', weeks: 8, ...over });
const names = (l: LibraryExercise[]) => l.map((e) => e.name);
const day = (label: string, ex: unknown[]) => ({ label, isRest: false, exercises: ex });
const rest = { label: 'Rest', isRest: true, exercises: [] };

describe('answers', () => {
  it('tidies whatever is posted', () => {
    const a = cleanAnswers({ goal: 'nonsense', daysPerWeek: 99, minutes: 47, focus: ['chest', 'chest', 'wings', 'back', 'legs', 'core'], avoidAreas: ['knee', 'spleen'], weeks: 7 });
    expect(a).toMatchObject({ goal: 'general-fitness', experience: 'beginner', daysPerWeek: 6, minutes: 45, equipment: 'full-gym', weeks: 8 });
    expect(a.focus).toEqual(['chest', 'back', 'legs']);
    expect(a.avoidAreas).toEqual(['knee']);
    expect(cleanAnswers(null).daysPerWeek).toBe(3);
  });
});

describe('the menu', () => {
  it('only offers what the member has the kit for', () => {
    expect(equipmentTier({ name: 'Dumbbell Bench Press' })).toBe(1);
    expect(equipmentTier({ name: 'Barbell Bench Press' })).toBe(2);
    expect(equipmentTier({ name: 'Lat Pulldown' })).toBe(3);
    expect(equipmentTier({ name: 'Push-Up', equipment: ['bodyweight'] })).toBe(0);
    expect(names(candidateExercises(LIB, A({ equipment: 'bodyweight' })))).toEqual(['Push-Up', 'Glute Bridge', 'Dead Bug']);
    const db = names(candidateExercises(LIB, A({ equipment: 'dumbbells' })));
    expect(db).toContain('Dumbbell Bench Press');
    expect(db).not.toContain('Barbell Bench Press');
    expect(db).not.toContain('Leg Press');
    expect(candidateExercises(LIB, A())).toHaveLength(LIB.length);
  });

  it('does not trust a bodyweight tag: anything needing a bench, a bar or weights is not bodyweight', () => {
    const tagged = (name: string) => equipmentTier({ name, equipment: ['bodyweight'] });
    for (const n of ['Bulgarian Split Squat', 'Step-Up', 'Hip Thrust', 'Bench Dip', 'Incline Push-Up on Bench', 'Seated Calf Raise']) expect(tagged(n)).toBeGreaterThanOrEqual(1);
    for (const n of ['Pull-Up', 'Chin-Up', 'Hanging Leg Raise', 'Dips', 'Inverted Row']) expect(tagged(n)).toBeGreaterThanOrEqual(2);
    for (const n of ['Lateral Raise', 'Hammer Curl', 'Goblet Squat', 'Weighted Sit-Up', 'Romanian Deadlift']) expect(equipmentTier({ name: n })).toBeGreaterThanOrEqual(1);
    for (const n of ['Push-Up', 'Bodyweight Squat', 'Walking Lunge', 'Reverse Lunge', 'Glute Bridge', 'Plank', 'Mountain Climbers', 'Burpee', 'Dead Bug', 'Wall Sit']) expect(tagged(n)).toBe(0);
    // Nothing says what it needs: gym only, never assumed to be equipment-free.
    expect(equipmentTier({ name: 'Zercher Something' })).toBe(3);
    expect(equipmentTier({ name: 'Abs: Exercise of Choice' })).toBe(3);
    const lib = [...LIB, { name: 'Bulgarian Split Squat', muscleGroups: ['legs'], equipment: ['bodyweight'] }, { name: 'Step-Up', muscleGroups: ['legs'], equipment: [] }, { name: 'Pull-Up', muscleGroups: ['back'], equipment: ['bodyweight'] }];
    expect(names(candidateExercises(lib, A({ equipment: 'bodyweight' })))).toEqual(['Push-Up', 'Glute Bridge', 'Dead Bug']);
  });

  it('leaves out everything that loads a flagged area', () => {
    const knee = names(candidateExercises(LIB, A({ avoidAreas: ['knee'] })));
    for (const n of ['Leg Press', 'Leg Extension', 'Back Squat', 'Goblet Squat', 'Romanian Deadlift', 'Glute Bridge']) expect(knee).not.toContain(n);
    expect(knee).toContain('Barbell Bench Press');
    const shoulder = names(candidateExercises(LIB, A({ avoidAreas: ['shoulder'] })));
    for (const n of ['Barbell Bench Press', 'Dumbbell Shoulder Press', 'Seated Cable Row', 'Lat Pulldown', 'Push-Up', 'Dumbbell Curl']) expect(shoulder).not.toContain(n);
    expect(shoulder).toContain('Leg Press');
    const back = names(candidateExercises(LIB, A({ avoidAreas: ['lower-back'] })));
    for (const n of ['Back Squat', 'Romanian Deadlift', 'Seated Cable Row', 'Goblet Squat']) expect(back).not.toContain(n);
  });

  it('offers eight areas and eight focus choices (even grids), and treats elbow and wrist alike', () => {
    expect(AREAS).toHaveLength(8);
    expect(FOCUS).toHaveLength(8);
    for (const area of ['elbow', 'wrist'] as const) {
      const left = names(candidateExercises(LIB, A({ avoidAreas: [area] })));
      for (const n of ['Barbell Bench Press', 'Dumbbell Curl', 'Seated Cable Row', 'Push-Up']) expect(left).not.toContain(n);
      expect(left).toContain('Leg Press');
    }
  });

  it('never offers the same lift twice', () => {
    expect(candidateExercises([...LIB, { name: 'barbell bench presses' }], A()).filter((e) => /bench press/i.test(e.name) && !/dumbbell/i.test(e.name))).toHaveLength(1);
  });
});

describe('weekly allowance', () => {
  it('buckets by the Monday of the member\'s week', () => {
    expect(weekKey('2026-12-04')).toBe('week-2026-11-30'); // a Friday
    expect(weekKey('2026-11-30')).toBe('week-2026-11-30'); // the Monday itself
    expect(weekKey('2026-12-06')).toBe('week-2026-11-30'); // Sunday, same week
    expect(weekKey('2026-12-07')).toBe('week-2026-12-07'); // next Monday
    expect(weekKey('nonsense')).toBe('week-unknown');
    expect(WEEKLY_BUILDS).toBe(2);
  });
});

describe('limits and prompt', () => {
  it('scale with experience and session length', () => {
    expect(limitsFor(A({ experience: 'beginner', minutes: 90 }))).toMatchObject({ maxExercises: 6, maxSets: 3, minReps: 8 });
    expect(limitsFor(A({ experience: 'advanced', minutes: 30 }))).toMatchObject({ maxExercises: 4, maxSets: 5 });
    expect(limitsFor(A({ goal: 'strength', experience: 'advanced' }))).toMatchObject({ minReps: 3, maxRest: 240 });
  });
  it('lists only the menu and names what was removed', () => {
    const a = A({ avoidAreas: ['knee'] });
    const p = buildPrompt(a, candidateExercises(LIB, a));
    expect(p).toContain('- Barbell Bench Press [chest]');
    expect(p).not.toContain('Leg Press');
    expect(p).toContain('must not be trained: Knee');
    expect(p).toContain('EXACTLY 3 are training days');
  });
});

describe('checking what the model returns', () => {
  const a = A();
  const menu = candidateExercises(LIB, a);
  const good = { name: 'Three Day Build', schedule: [
    day('Monday: Push', [{ name: 'barbell bench press', sets: 4, reps: '8-10', restSeconds: 90 }, { name: 'Dumbbell Shoulder Press', sets: 3, reps: 10, restSeconds: 75 }, { name: 'Push-Up', sets: 3, reps: '12-15', restSeconds: 60 }]),
    rest,
    day('Pull', [{ name: 'Seated Cable Row', sets: 4, reps: '8-10', restSeconds: 90 }, { name: 'Lat Pulldown', sets: 3, reps: '10-12', restSeconds: 75 }, { name: 'Dumbbell Curl', sets: 3, reps: 12, restSeconds: 60 }]),
    rest,
    day('Legs', [{ name: 'Back Squat', sets: 4, reps: '6-8', restSeconds: 120 }, { name: 'Leg Press', sets: 3, reps: 10, restSeconds: 90 }, { name: 'DB Goblet Squat', sets: 3, reps: 12, restSeconds: 60 }]),
    rest, rest,
  ] };

  it('accepts a good week, with menu spellings and ranges', () => {
    const r = sanitizeAiProgram(good, menu, a);
    expect(r.problems).toEqual([]);
    expect(r.dropped).toEqual([]);
    expect(r.value.schedule[0]).toMatchObject({ label: 'Push', isRest: false });
    expect(r.value.schedule[0].exercises[0]).toEqual({ name: 'Barbell Bench Press', sets: 4, reps: 8, repsMax: 10, restSeconds: 90 });
    expect(r.value.schedule[4].exercises[2].name).toBe('Goblet Squat');
    expect(r.value.schedule.filter((d) => !d.isRest)).toHaveLength(3);
  });

  it('drops invented exercises and forces the numbers into range', () => {
    const wild = { ...good, schedule: [...good.schedule] };
    wild.schedule[0] = day('Push', [
      { name: 'Behind-the-Neck Guillotine Press', sets: 5, reps: 5, restSeconds: 60 },
      { name: 'Barbell Bench Press', sets: 12, reps: 1, restSeconds: 900 },
      { name: 'Barbell Bench Press', sets: 3, reps: 10, restSeconds: 60 },
      { name: 'Push-Up', sets: 0, reps: 80, restSeconds: 5 },
      { name: 'Dumbbell Shoulder Press', sets: 3, reps: 10, restSeconds: 60 },
    ]);
    const r = sanitizeAiProgram(wild, menu, a);
    expect(r.dropped).toEqual(['Behind-the-Neck Guillotine Press']);
    const d = r.value.schedule[0].exercises;
    expect(d.map((e) => e.name)).toEqual(['Barbell Bench Press', 'Push-Up', 'Dumbbell Shoulder Press']);
    expect(d[0]).toMatchObject({ sets: 4, reps: 5, restSeconds: 150 });
    expect(d[1]).toMatchObject({ sets: 2, reps: 20, restSeconds: 30 });
    expect(r.problems).toEqual([]);
  });

  it('never uses an exercise that was removed from the menu', () => {
    const k = A({ avoidAreas: ['knee'] });
    const r = sanitizeAiProgram(good, candidateExercises(LIB, k), k);
    expect(r.value.schedule.flatMap((d) => d.exercises.map((e) => e.name))).not.toContain('Leg Press');
    expect(r.dropped).toEqual(expect.arrayContaining(['Back Squat', 'Leg Press', 'DB Goblet Squat']));
    expect(r.problems.join(' ')).toMatch(/Only 2 of 3 training days/);
  });

  it('caps training days at what was asked and reports a thin or empty answer', () => {
    const six = { name: 'x', schedule: [0, 1, 2, 3, 4, 5, 6].map(() => good.schedule[0]) };
    expect(sanitizeAiProgram(six, menu, a).value.schedule.filter((d) => !d.isRest)).toHaveLength(3);
    expect(sanitizeAiProgram(null, menu, a).problems.length).toBeGreaterThan(0);
    expect(sanitizeAiProgram({ schedule: 'no' }, menu, a).value.schedule).toHaveLength(7);
    const thin = { name: 'x', schedule: [day('A', [{ name: 'Push-Up', sets: 3, reps: 10 }]), rest, good.schedule[2], rest, good.schedule[4], rest, rest] };
    expect(sanitizeAiProgram(thin, menu, a).problems[0]).toMatch(/Monday came back with only 1 usable exercise/);
  });
});
