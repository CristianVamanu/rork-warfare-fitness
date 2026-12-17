import { describe, it, expect } from 'vitest';
import { cleanCustomProgram, customProgramDoc, cleanExercise, blankWeek, readReps, repsText } from './customProgram';

const week = () => { const w = blankWeek(); w[0] = { label: 'Push', isRest: false, exercises: [{ name: ' Bench  Press ', sets: 4, reps: 8, restSeconds: 120 }, { name: '', sets: 3, reps: 10, restSeconds: 90 }] }; return w; };

describe('custom program', () => {
  it('accepts a simple week and tidies it', () => {
    const { value, problems } = cleanCustomProgram({ name: 'My split', weeks: 6, schedule: week() });
    expect(problems).toEqual([]);
    expect(value.schedule).toHaveLength(7);
    expect(value.schedule[0].exercises).toEqual([{ name: 'Bench Press', sets: 4, reps: 8, restSeconds: 120 }]);
    expect(value.schedule[1]).toEqual({ label: 'Rest', isRest: true, exercises: [] });
  });
  it('saves a program with no end date as ongoing', () => {
    const { value, problems } = cleanCustomProgram({ name: 'My split', weeks: 6, schedule: week(), ongoing: true });
    expect(problems).toEqual([]);
    expect(value).toMatchObject({ ongoing: true, weeks: 52 });
    expect(customProgramDoc(value, 'u1')).toMatchObject({ ongoing: true, cycleWeeks: 1 });
    // A fixed-length program is written with ongoing false, so an edit can turn it off.
    expect(customProgramDoc(cleanCustomProgram({ name: 'My split', weeks: 6, schedule: week() }).value, 'u1')).toMatchObject({ ongoing: false, weeks: 6 });
  });
  it('says what is wrong', () => {
    expect(cleanCustomProgram({ name: 'x', weeks: 6, schedule: week() }).problems).toHaveLength(1);
    expect(cleanCustomProgram({ name: 'All rest', weeks: 6, schedule: blankWeek() }).problems).toEqual(['Add at least one training day.']);
    const w = week(); w[2] = { label: 'Legs', isRest: false, exercises: [] };
    expect(cleanCustomProgram({ name: 'Empty day', weeks: 6, schedule: w }).problems[0]).toMatch(/Wednesday/);
    expect(cleanCustomProgram(null).problems.length).toBeGreaterThan(0);
  });
  it('clamps numbers and lengths', () => {
    expect(cleanExercise({ name: 'Squat', sets: 99, reps: 0, restSeconds: 9999 })).toEqual({ name: 'Squat', sets: 10, reps: 1, restSeconds: 600 });
    expect(cleanCustomProgram({ name: 'Long', weeks: 500, schedule: week() }).value.weeks).toBe(52);
    const w = week(); w[0].exercises = Array.from({ length: 40 }, (_, i) => ({ name: `Lift ${i}`, sets: 3, reps: 10, restSeconds: 60 }));
    expect(cleanCustomProgram({ name: 'Many', weeks: 4, schedule: w }).value.schedule[0].exercises).toHaveLength(15);
  });
  it('builds a private program document owned by the member', () => {
    const doc = customProgramDoc(cleanCustomProgram({ name: 'My split', weeks: 6, schedule: week() }).value, 'u1');
    expect(doc).toMatchObject({ ownerId: 'u1', createdBy: 'u1', visibility: 'personal', isPublic: false, daysPerWeek: 1, weeks: 6 });
    expect(doc.schedule[0].exercises[0].id).toBe('d0e0');
    expect(doc.exercises).toHaveLength(1);
  });
  it('keeps a rep range and stores it the way library programs do', () => {
    expect(cleanExercise({ name: 'Bench', sets: 4, reps: 8, repsMax: 10, restSeconds: 90 })).toEqual({ name: 'Bench', sets: 4, reps: 8, repsMax: 10, restSeconds: 90 });
    expect(cleanExercise({ name: 'Bench', sets: 4, reps: 8, repsMax: 6, restSeconds: 90 })).toEqual({ name: 'Bench', sets: 4, reps: 8, restSeconds: 90 });
    const w = blankWeek(); w[0] = { label: 'Push', isRest: false, exercises: [{ name: 'Bench', sets: 4, reps: 8, repsMax: 10, restSeconds: 90 }] };
    const docEx = customProgramDoc(cleanCustomProgram({ name: 'Range', weeks: 4, schedule: w }).value, 'u').schedule[0].exercises[0];
    expect(docEx.reps).toBe('8-10');
    expect('repsMax' in docEx).toBe(false);
    expect(readReps('8-10')).toEqual({ reps: 8, repsMax: 10 });
    expect(readReps(12)).toEqual({ reps: 12 });
    expect(repsText({ reps: 8, repsMax: 10 })).toBe('8–10');
  });
});
