import { describe, it, expect } from 'vitest';
import { AREAS, STYLES, GOALS, MONTHLY_BUILDS, monthKey, cleanAnswers, cleanKit, kitAllows, describeAnswers, candidateExercises, limitsFor, buildPrompt, sanitizeAiProgram, regionsFor, type BuildAnswers, type LibraryExercise } from './aiProgram';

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
const GYM = ['dumbbells', 'barbell', 'machines', 'bands'];
const A = (over: Partial<BuildAnswers> = {}): BuildAnswers => cleanAnswers({ goal: 'build-muscle', style: 'full-body', experience: 'intermediate', daysPerWeek: 3, minutes: 60, kit: GYM, weeks: 8, ...over });
const names = (l: LibraryExercise[]) => l.map((e) => e.name);
const day = (label: string, ex: unknown[]) => ({ label, isRest: false, exercises: ex });
const rest = { label: 'Rest', isRest: true, exercises: [] };

describe('answers', () => {
  it('tidies whatever is posted', () => {
    const a = cleanAnswers({ goal: 'nonsense', style: 'legs-only', daysPerWeek: 99, minutes: 47, kit: ['machines', 'jetpack', 'machines'], avoidAreas: ['knee', 'spleen'], weeks: 7 });
    expect(a).toMatchObject({ goal: 'general-fitness', style: 'full-body', experience: 'beginner', daysPerWeek: 6, minutes: 30, kit: ['machines'], weeks: 8 });
    expect(a.avoidAreas).toEqual(['knee']);
    expect(cleanAnswers(null)).toMatchObject({ daysPerWeek: 3, kit: ['bodyweight'] });
  });
  it('bodyweight only means nothing else; any real kit replaces it', () => {
    expect(cleanKit(['bodyweight'])).toEqual(['bodyweight']);
    expect(cleanKit([])).toEqual(['bodyweight']);
    expect(cleanKit(['bodyweight', 'dumbbells'])).toEqual(['dumbbells']);
    expect(cleanKit(['bands', 'dumbbells'])).toEqual(['dumbbells', 'bands']);
  });
  it('has the five goals and four styles of the screens, and describes the answers', () => {
    expect(GOALS.map((g) => g.label)).toEqual(['Build muscle', 'Lose weight', 'Get stronger', 'Improve endurance', 'Be more active']);
    expect(STYLES.map((g) => g.label)).toEqual(['Full Body', 'Upper Body', 'Lower Body', 'Core Focus']);
    expect(describeAnswers(A({ minutes: 30, daysPerWeek: 3, kit: ['dumbbells', 'bands'] }))).toMatchObject({ goal: 'Build muscle', style: 'Full Body', minutes: '30 min', days: '3× per week', kit: 'Dumbbells, Resistance bands', intensity: 'Moderate' });
  });
});

describe('the menu', () => {
  it('only offers what the member has the kit for, item by item', () => {
    const only = (kit: string[]) => names(candidateExercises(LIB, A({ kit: kit as BuildAnswers['kit'] })));
    expect(only(['bodyweight'])).toEqual(['Push-Up', 'Glute Bridge', 'Dead Bug']);
    const db = only(['dumbbells']);
    for (const n of ['Dumbbell Bench Press', 'Dumbbell Shoulder Press', 'Dumbbell Curl', 'Goblet Squat', 'Push-Up']) expect(db).toContain(n);
    for (const n of ['Barbell Bench Press', 'Back Squat', 'Leg Press', 'Lat Pulldown', 'Seated Cable Row']) expect(db).not.toContain(n);
    const bb = only(['barbell']);
    expect(bb).toContain('Barbell Bench Press'); expect(bb).toContain('Back Squat'); expect(bb).not.toContain('Dumbbell Bench Press'); expect(bb).not.toContain('Leg Press');
    const m = only(['machines']);
    expect(m).toContain('Leg Press'); expect(m).toContain('Lat Pulldown'); expect(m).not.toContain('Barbell Bench Press'); expect(m).not.toContain('Dumbbell Bench Press');
    expect(only(['bands'])).toEqual(['Push-Up', 'Glute Bridge', 'Dead Bug']);
    expect(only(GYM)).toHaveLength(LIB.length);
  });

  it('does not trust a bodyweight tag: anything needing a bench, a bar or weights is not bodyweight', () => {
    const bw = (name: string, equipment: string[] = ['bodyweight']) => kitAllows({ name, equipment }, ['bodyweight']);
    for (const n of ['Bulgarian Split Squat', 'Step-Up', 'Hip Thrust', 'Bench Dip', 'Seated Calf Raise', 'Pull-Up', 'Chin-Up', 'Hanging Leg Raise', 'Dips', 'Lateral Raise', 'Hammer Curl', 'Goblet Squat', 'Weighted Sit-Up', 'Romanian Deadlift', 'Zercher Something', 'Abs: Exercise of Choice']) expect(bw(n)).toBe(false);
    for (const n of ['Push-Up', 'Diamond Push Up', 'Bodyweight Squat', 'Walking Lunge', 'Glute Bridge', 'Plank', 'Mountain Climbers', 'Burpee', 'Bear Crawl', 'Dead Bug', 'Wall Sit']) expect(bw(n)).toBe(true);
    // A pull-up bar comes with a barbell rack or a gym; dumbbells alone do not give you one.
    expect(kitAllows({ name: 'Pull-Up' }, ['dumbbells'])).toBe(false);
    expect(kitAllows({ name: 'Pull-Up' }, ['barbell'])).toBe(true);
    // A band exercise needs a band.
    expect(kitAllows({ name: 'Band Pull-Apart' }, ['dumbbells'])).toBe(false);
    expect(kitAllows({ name: 'Band Pull-Apart' }, ['bands'])).toBe(true);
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

  it('offers eight areas (an even grid), and treats elbow and wrist alike', () => {
    expect(AREAS).toHaveLength(8);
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

describe('monthly allowance', () => {
  it('buckets by the member\'s calendar month', () => {
    expect(monthKey('2026-12-01')).toBe('month-2026-12');
    expect(monthKey('2026-12-31')).toBe('month-2026-12');
    expect(monthKey('2027-01-01')).toBe('month-2027-01'); // a new month, a new allowance
    expect(monthKey('nonsense')).toBe('month-unknown');
    expect(monthKey('2026-13-01')).toBe('month-unknown');
    expect(MONTHLY_BUILDS).toBe(2);
  });
});

describe('limits and prompt', () => {
  it('scale with experience and session length', () => {
    expect(limitsFor(A({ experience: 'beginner', minutes: 90 }))).toMatchObject({ maxExercises: 6, maxSets: 3, minReps: 8 });
    expect(limitsFor(A({ experience: 'advanced', minutes: 30 }))).toMatchObject({ maxExercises: 4, maxSets: 5 });
    expect(limitsFor(A({ minutes: 15 }))).toMatchObject({ maxExercises: 3, minExercises: 2, maxSets: 2 });
    expect(limitsFor(A({ goal: 'endurance' }))).toMatchObject({ maxReps: 25, maxRest: 90 });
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
    // The knee-safe days that survived are repeated to reach the 3 days asked for, not refused.
    expect(r.problems).toEqual([]);
    expect(r.value.schedule.filter((d) => !d.isRest)).toHaveLength(3);
  });

  it('caps training days at what was asked and reports a thin or empty answer', () => {
    const six = { name: 'x', schedule: [0, 1, 2, 3, 4, 5, 6].map(() => good.schedule[0]) };
    expect(sanitizeAiProgram(six, menu, a).value.schedule.filter((d) => !d.isRest)).toHaveLength(3);
    expect(sanitizeAiProgram(null, menu, a).problems.length).toBeGreaterThan(0);
    expect(sanitizeAiProgram({ schedule: 'no' }, menu, a).value.schedule).toHaveLength(7);
    const thin = { name: 'x', schedule: [day('A', [{ name: 'Push-Up', sets: 3, reps: 10 }]), rest, good.schedule[2], rest, good.schedule[4], rest, rest] };
    expect(sanitizeAiProgram(thin, menu, a).problems[0]).toMatch(/Monday came back with only 1 usable exercise/);
    // The model wrote 3 of 5 days: the sessions it wrote are repeated on rest days, spread out.
    const five = sanitizeAiProgram(good, menu, A({ daysPerWeek: 5 }));
    expect(five.problems).toEqual([]);
    const train = five.value.schedule.map((d) => !d.isRest);
    expect(train.filter(Boolean)).toHaveLength(5);
    expect(five.value.schedule.filter((d) => !d.isRest).map((d) => d.label)).toEqual(expect.arrayContaining(['Push', 'Pull', 'Legs']));
  });
});

describe('week quality, not just day count', () => {
  const a = A({ daysPerWeek: 3 });
  const menu = candidateExercises(LIB, a);
  const legs = (label = 'Legs') => day(label, [{ name: 'Back Squat', sets: 3, reps: 8 }, { name: 'Leg Press', sets: 3, reps: 10 }, { name: 'Romanian Deadlift', sets: 3, reps: 10 }]);
  const push = day('Push', [{ name: 'Barbell Bench Press', sets: 3, reps: 8 }, { name: 'Dumbbell Bench Press', sets: 3, reps: 10 }, { name: 'Dumbbell Shoulder Press', sets: 3, reps: 10 }]);
  const pull = day('Pull', [{ name: 'Seated Cable Row', sets: 3, reps: 10 }, { name: 'Lat Pulldown', sets: 3, reps: 10 }, { name: 'Dumbbell Curl', sets: 3, reps: 12 }]);

  it('accepts a sound push / pull / legs week', () => {
    expect(sanitizeAiProgram({ name: 'PPL', schedule: [push, rest, pull, rest, legs(), rest, rest] }, menu, a).problems).toEqual([]);
  });
  it('refuses the same area hard on back-to-back days, Sunday to Monday included, when no order of the sessions avoids it', () => {
    const two = A({ daysPerWeek: 2 });
    const r = sanitizeAiProgram({ name: 'x', schedule: [legs(), legs('Legs B'), rest, rest, rest, rest, rest] }, menu, two);
    expect(r.problems.join(' ')).toMatch(/Monday and Tuesday both train (back and )?legs hard/);
    const wrap = sanitizeAiProgram({ name: 'x', schedule: [legs(), rest, rest, rest, rest, rest, legs('Legs B')] }, menu, two);
    expect(wrap.problems.join(' ')).toMatch(/Sunday and Monday both train (back and )?legs hard/);
  });
  it('refuses more weekly sets for an area than the level recovers from', () => {
    const b = A({ daysPerWeek: 3, experience: 'beginner' });
    const big = day('Legs', [{ name: 'Back Squat', sets: 3, reps: 10 }, { name: 'Leg Press', sets: 3, reps: 10 }, { name: 'Romanian Deadlift', sets: 3, reps: 10 }, { name: 'Goblet Squat', sets: 3, reps: 10 }, { name: 'Glute Bridge', sets: 3, reps: 10 }, { name: 'Leg Extension', sets: 3, reps: 12 }]);
    const r = sanitizeAiProgram({ name: 'x', schedule: [big, rest, push, rest, { ...big, label: 'Legs B' }, rest, rest] }, candidateExercises(LIB, b), b);
    // 36 sets came back; the week is trimmed to the cap by taking work away, not refused.
    const legSets = r.value.schedule.flatMap((d) => d.exercises).filter((e) => regionsFor(e.name).includes('legs')).reduce((x, e) => x + e.sets, 0);
    expect(legSets).toBeLessThanOrEqual(14);
    expect(r.problems.join(' ')).not.toMatch(/sets a week/);
    for (const d of r.value.schedule.filter((x) => !x.isRest)) {
      expect(d.exercises.length).toBeGreaterThanOrEqual(3);
      for (const e of d.exercises) expect(e.sets).toBeGreaterThanOrEqual(2);
    }
  });
  it('trims a set or two over the cap (the live failure: 16 sets for a beginner) instead of refusing', () => {
    const b = A({ daysPerWeek: 3, experience: 'beginner' });
    const lower = day('Lower', [{ name: 'Back Squat', sets: 3, reps: 10 }, { name: 'Leg Press', sets: 3, reps: 10 }, { name: 'Glute Bridge', sets: 2, reps: 12 }]);
    const r = sanitizeAiProgram({ name: 'x', schedule: [lower, rest, push, rest, { ...lower, label: 'Lower B' }, rest, pull] }, candidateExercises(LIB, b), A({ daysPerWeek: 4, experience: 'beginner' }));
    const legSets = r.value.schedule.flatMap((d) => d.exercises).filter((e) => regionsFor(e.name).includes('legs')).reduce((x, e) => x + e.sets, 0);
    expect(legSets).toBe(14);
    expect(r.problems).toEqual([]);
    // nothing was removed, only sets taken off
    expect(r.value.schedule.filter((d) => !d.isRest).map((d) => d.exercises.length)).toEqual([3, 3, 3, 3]);
  });
  it('still refuses when the week cannot be trimmed to the cap within the limits', () => {
    const b = A({ daysPerWeek: 6, experience: 'beginner' });
    const l = (label: string) => day(label, [{ name: 'Back Squat', sets: 3, reps: 10 }, { name: 'Leg Press', sets: 3, reps: 10 }, { name: 'Glute Bridge', sets: 3, reps: 12 }]);
    const r = sanitizeAiProgram({ name: 'x', schedule: [l('A'), l('B'), l('C'), rest, l('D'), l('E'), l('F')] }, candidateExercises(LIB, b), b);
    expect(r.problems.join(' ')).toMatch(/legs gets \d+ sets a week; 14 is the most for beginner/);
  });
  it('tells the model the weekly cap for this level', () => {
    expect(buildPrompt(A({ experience: 'beginner' }), menu)).toMatch(/chest, back and legs each get no more than 14 sets/);
    expect(buildPrompt(A({ experience: 'advanced' }), menu)).toMatch(/no more than 26 sets/);
  });
  it('reorders sessions so the same area is not hard on back-to-back days (the live failure: Sunday and Monday both back)', () => {
    const six = A({ daysPerWeek: 6 });
    // pull, push, legs, rest, push, legs, pull: Sunday (pull) runs into Monday (pull)
    const r = sanitizeAiProgram({ name: 'x', schedule: [pull, push, legs(), rest, push, legs('Legs B'), { ...pull, label: 'Pull B' }] }, candidateExercises(LIB, six), six);
    expect(r.problems).toEqual([]);
    const s2 = r.value.schedule;
    expect(s2.map((d) => d.isRest)).toEqual([false, false, false, true, false, false, false]); // rest day stays put
    expect(s2.filter((d) => !d.isRest).map((d) => d.label).sort()).toEqual(['Legs', 'Legs B', 'Pull', 'Pull B', 'Push', 'Push'].sort()); // same sessions
    expect(s2[6].label.startsWith('Pull') && s2[0].label.startsWith('Pull')).toBe(false);
  });
  it('leaves a sound week in the order the model wrote it', () => {
    const r = sanitizeAiProgram({ name: 'PPL', schedule: [push, rest, pull, rest, legs(), rest, rest] }, menu, a);
    expect(r.value.schedule.map((d) => d.label)).toEqual(['Push', 'Rest', 'Pull', 'Rest', 'Legs', 'Rest', 'Rest']);
  });
  it('tells the model the back-to-back rule', () => {
    expect(buildPrompt(a, menu)).toMatch(/Never train chest, back or legs hard on back-to-back days/);
  });
  it('refuses a week that leaves out an area the member can train', () => {
    const r = sanitizeAiProgram({ name: 'x', schedule: [push, rest, push, rest, push, rest, rest] }, menu, a);
    expect(r.problems.join(' ')).toMatch(/Nothing trains back all week/);
    expect(r.problems.join(' ')).toMatch(/Nothing trains legs all week/);
  });
  it('the repeat fallback never puts a repeat next to the same area, and refuses when it cannot', () => {
    // 4 days asked, a legs day and a push day written: repeats go where they get recovery.
    const r = sanitizeAiProgram({ name: 'x', schedule: [legs(), rest, push, rest, pull, rest, rest] }, menu, A({ daysPerWeek: 4 }));
    expect(r.repeated).toBe(true);
    expect(r.value.schedule.filter((d) => !d.isRest)).toHaveLength(4);
    expect(r.problems).toEqual([]);
    // 5 days from only legs and push: a fifth day would sit next to the same area, so it is refused, not padded.
    const five = sanitizeAiProgram({ name: 'x', schedule: [legs(), rest, push, rest, rest, rest, rest] }, menu, A({ daysPerWeek: 5 }));
    expect(five.problems.join(' ')).toMatch(/training days could be built with enough recovery/);
    expect(five.problems.join(' ')).not.toMatch(/both train/);
    // One legs session asked for 6 days: there is no way to repeat it with recovery.
    const six = sanitizeAiProgram({ name: 'x', schedule: [legs(), rest, rest, rest, rest, rest, rest] }, menu, A({ daysPerWeek: 6 }));
    expect(six.problems.join(' ')).toMatch(/training days could be built with enough recovery/);
  });
});
