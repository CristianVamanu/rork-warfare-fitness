import { describe, it, expect } from 'vitest';
import { programFileProblem } from './programImport';

const rest = { isRest: true, exercises: [] };
const train = { label: 'A', exercises: [{ name: 'Squat', sets: 3, reps: '8-10' }] };
const week = [train, rest, train, rest, train, rest, rest];

describe('programFileProblem', () => {
  it('accepts a phased program', () => {
    expect(programFileProblem({ name: 'X', weeks: 8, daysPerWeek: 3, phases: [{ startWeek: 1, endWeek: 8, schedule: week }] })).toBeNull();
  });
  it('accepts a flat schedule', () => {
    expect(programFileProblem({ name: 'X', weeks: 4, daysPerWeek: 3, schedule: week })).toBeNull();
  });
  it('rejects non-objects and missing names', () => {
    expect(programFileProblem([])).toMatch(/one program/);
    expect(programFileProblem({ weeks: 4, daysPerWeek: 3, schedule: week })).toMatch(/no name/);
  });
  it('rejects a schedule without 7 days', () => {
    expect(programFileProblem({ name: 'X', weeks: 4, daysPerWeek: 3, schedule: [train] })).toMatch(/7 days/);
  });
  it('rejects phases outside the program length', () => {
    expect(programFileProblem({ name: 'X', weeks: 4, daysPerWeek: 3, phases: [{ startWeek: 1, endWeek: 6, schedule: week }] })).toMatch(/within 1 to 4/);
  });
  it('rejects exercises without sets or reps', () => {
    const bad = [{ exercises: [{ name: 'Squat', sets: 0, reps: '5' }] }, rest, rest, rest, rest, rest, rest];
    expect(programFileProblem({ name: 'X', weeks: 4, daysPerWeek: 1, schedule: bad })).toMatch(/sets/);
    const bad2 = [{ exercises: [{ name: 'Squat', sets: 3 }] }, rest, rest, rest, rest, rest, rest];
    expect(programFileProblem({ name: 'X', weeks: 4, daysPerWeek: 1, schedule: bad2 })).toMatch(/no reps/);
  });
});
