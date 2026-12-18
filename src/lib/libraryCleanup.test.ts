import { describe, it, expect } from 'vitest';
import { planCleanup, cleanupFileProblem, type CleanupOp } from './libraryCleanup';

const lib = [
  { id: 'a', name: 'Barebell Curl', videoUrl: 'u1' },
  { id: 'b', name: 'Elliptical(1)', videoUrl: 'u2' },
  { id: 'c', name: 'Renamed Since', videoUrl: 'u3' },
];
const ops: CleanupOp[] = [
  { videoUrl: 'u1', was: 'Barebell Curl', action: 'update', name: 'Barbell Curl', muscleGroups: ['Biceps'], aliases: ['Barebell Curl'] },
  { videoUrl: 'u2', was: 'Elliptical(1)', action: 'delete' },
  { videoUrl: 'u3', was: 'Old Name', action: 'delete' },
  { videoUrl: 'gone', was: 'X', action: 'delete' },
  { videoUrl: 'u1', was: 'Barebell Curl', action: 'delete' },
];

describe('planCleanup', () => {
  it('applies steps only to clips that still match, once each', () => {
    const p = planCleanup(ops, lib);
    expect(p.updates).toEqual([{ id: 'a', from: 'Barebell Curl', name: 'Barbell Curl', muscleGroups: ['Biceps'], aliases: ['Barebell Curl'] }]);
    expect(p.deletes).toEqual([{ id: 'b', name: 'Elliptical(1)' }]);
    expect(p.skipped).toBe(3);
  });
});
describe('cleanupFileProblem', () => {
  it('accepts a good file and rejects others', () => {
    expect(cleanupFileProblem({ ops })).toBeNull();
    expect(cleanupFileProblem({ name: 'A program' })).toMatch(/not a library cleanup/);
    expect(cleanupFileProblem({ ops: [{ videoUrl: 'u', was: 'A', action: 'update', name: '' }] })).toMatch(/broken step/);
  });
});
