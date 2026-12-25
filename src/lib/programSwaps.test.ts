import { describe, it, expect } from 'vitest';
import { firstWeek, isSwappable, repsFor, sameWords, videoSwaps, withSwaps } from './programSwaps';
import { getProgramDayForDow } from './programs';
import { exerciseKey } from './exerciseName';
import type { Exercise, Program } from '@/types';

const ex = (name: string, reps: number | string = 8, more: Partial<Exercise> = {}): Exercise => ({ id: exerciseKey(name), name, sets: 4, reps, restSeconds: 90, ...more });
const LIB = ['Barbell Bench Press', 'Dumbbell Bench Press', 'Push Ups', 'Incline Push Ups', 'Lever Chest Press', 'Barbell Back Squats', 'Barbell Front Squat', 'Goblet Squat', 'Bodyweight Squats', 'Lateral Pulldown', 'Pull Ups', 'Chin Ups', 'Dumbbell Row', 'Cable Seated Row', 'Bent Over Row', 'Barebell Curl', 'Dumbbell Biceps Curl', 'Hammer Curl', 'Commando Pull Up']
  .map((name) => ({ name, videoUrl: `https://x.test/${name}.mp4` }));
const names = (e: Exercise, o = {}) => videoSwaps(e, LIB, o).map((x) => x.name);
const prog = (): Program => ({
  id: 'p', name: 'Alpha', description: '', level: 'intermediate', goal: 'strength', weeks: 4, daysPerWeek: 2, exercises: [ex('Bench Press')],
  phases: [
    { id: 'a', label: 'A', startWeek: 1, endWeek: 2, schedule: [{ label: 'Push', isRest: false, exercises: [ex('Bench Press', 5, { notes: 'Bar to mid chest' }), ex('Dumbbell Bench Press', 10)] }, { label: 'Rest', isRest: true, exercises: [] }, { label: 'Monday - Run', isRest: false, exercises: [ex('Easy Run', '3 miles', { isCardio: true }), ex('Back Squat', 5)] }] },
    { id: 'b', label: 'B', startWeek: 3, endWeek: 4, schedule: [{ label: 'Push', isRest: false, exercises: [ex('Barbell Bench Press', 3)] }] },
  ],
} as unknown as Program);

describe('isSwappable', () => {
  it('keeps the sessions that are the program', () => {
    for (const e of [ex('Easy Run', '3 miles'), ex('Plank', '60s'), ex('Pull-Up Max Test', 'AMRAP'), ex('Push-Up EMOM', 'max in 40s'), ex("Farmer's Carry", 60), ex('Tabata', 20, { isHiit: true }), ex('Bench Press', '1x40m')]) expect(isSwappable(e), e.name).toBe(false);
    for (const e of [ex('Bench Press'), ex('Barbell Row', '8-12'), ex('Pull-Up', 5)]) expect(isSwappable(e), e.name).toBe(true);
  });
});

describe('videoSwaps', () => {
  it('offers only known lifts of the same movement that have a video', () => {
    expect(names(ex('Bench Press'))).toEqual(['Dumbbell Bench Press', 'Machine Chest Press', 'Push-Up', 'Incline Push-Up']);
    expect(names(ex('Pull-Up'))).not.toContain('Commando Pull-Up');
    expect(videoSwaps(ex('Bench Press'), [])).toEqual([]);
  });
  it('keeps to the kit the member has', () => expect(names(ex('Bench Press'), { equipment: 'minimal' })).toEqual(['Push-Up', 'Incline Push-Up']));
  it('does not turn high-rep push-ups into bench presses', () => expect(names(ex('Push-Up', 25))).toEqual(['Incline Push-Up']));
  it('does not offer the same lift under a plainer name', () => expect(names(ex('Seated Dumbbell Curls'))).toEqual(['Barbell Curl', 'Hammer Curl']));
});

describe('repsFor', () => {
  it('changes reps only where the new lift makes them wrong', () => {
    expect(repsFor(ex('Bench Press', '8-12'), 'Dumbbell Bench Press')).toBe('8-12');
    expect(repsFor(ex('Lat Pulldown', 12), 'Pull-Up')).toBe(8);
    expect(repsFor(ex('Back Squat', 5), 'Bodyweight Squat')).toBe(12);
    expect(repsFor(ex('Back Squat', 4), 'Goblet Squat')).toBe(8);
    expect(repsFor(ex('Barbell Row', 8), 'Dumbbell Row')).toBe('8 each side');
    expect(repsFor(ex('Dumbbell Row', '10 each side'), 'Seated Cable Row')).toBe(10);
    expect(repsFor(ex('Weighted Pull-Up', 5), 'Pull-Up')).toBe(8);
  });
});

describe('withSwaps', () => {
  const swaps = { [exerciseKey('Bench Press')]: { from: 'Bench Press', name: 'Push-Up', videoUrl: 'v' }, [exerciseKey('Easy Run')]: { from: 'Easy Run', name: 'Rower' } };
  it('lays the swap over every week without touching the program', () => {
    const p = prog(); const before = JSON.stringify(p);
    const mine = withSwaps(p, swaps);
    expect(getProgramDayForDow(mine, 0)!.exercises[0]).toMatchObject({ name: 'Push-Up', reps: 12, sets: 4, restSeconds: 90, swappedFrom: 'Bench Press', programReps: 5, videoUrl: 'v' });
    expect(getProgramDayForDow(mine, 0)!.exercises[0].notes).toBeUndefined();
    expect(getProgramDayForDow(mine, 14)!.exercises[0].name).toBe('Push-Up');
    expect(JSON.stringify(p)).toBe(before);
    expect([mine.name, mine.weeks, mine.daysPerWeek]).toEqual([p.name, p.weeks, p.daysPerWeek]);
  });
  it('never replaces a locked session', () => expect(withSwaps(prog(), swaps).phases![0].schedule[2].exercises[0].name).toBe('Easy Run'));
  it('gives the program back unchanged when there are no swaps', () => { const p = prog(); expect(withSwaps(p, {})).toBe(p); expect(withSwaps(p, undefined)).toBe(p); expect(withSwaps(null, swaps)).toBeNull(); });
  it('keeps a superset together', () => {
    const p = { ...prog(), phases: undefined, schedule: [{ label: 'A', isRest: false, exercises: [ex('Bench Press', 8, { notes: 'Superset: elbows in' })] }] } as unknown as Program;
    expect(withSwaps(p, swaps).schedule![0].exercises[0].notes).toMatch(/superset/i);
  });
});

describe('firstWeek', () => {
  const w = firstWeek(prog(), LIB);
  it('lists training days only, with no notes or rest times', () => {
    expect(w.map((d) => d.label)).toEqual(['Push', 'Run']);
    expect(Object.keys(w[0].items[0]).sort()).toEqual(['key', 'locked', 'muscle', 'name', 'options', 'reps', 'sets', 'videoUrl']);
  });
  it('never offers a lift that is already on the same day', () => expect(w[0].items[0].options.map((o) => o.name)).not.toContain('Dumbbell Bench Press'));
  it('shows a plainer-named demo for the same lift, never for a different one', () => {
    const one = (name: string) => firstWeek({ ...prog(), phases: undefined, schedule: [{ label: 'A', isRest: false, exercises: [ex(name)] }] } as unknown as Program, LIB)[0].items[0].videoUrl;
    expect(one('Seated Dumbbell Curls')).toMatch(/Dumbbell Biceps Curl/);
    expect(one('Incline Dumbbell Curl')).toBeUndefined();
    expect(one('Seated Dumbbell Curls (One Arm at a Time)')).toMatch(/Dumbbell Biceps Curl/);
  });
  it('knows two names for one lift', () => {
    expect(sameWords('Incline Dumbbell Press', 'Dumbbell Incline Bench Press')).toBe(true);
    expect(sameWords('Incline Dumbbell Press', 'Dumbbell Bench Press')).toBe(false);
  });
  it('locks the run', () => expect(w[1].items[0]).toMatchObject({ locked: true, options: [] }));
});
