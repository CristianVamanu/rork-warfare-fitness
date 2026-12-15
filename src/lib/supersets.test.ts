import { describe, it, expect } from 'vitest';
import { supersetRange, supersetStep, detectSupersets, toggleSuperset } from './supersets';

describe('supersetRange', () => {
  it('is the exercise alone when nothing is linked', () => { expect(supersetRange(new Set(), 2, 5)).toEqual([2, 2]); });
  it('covers a pair from either side', () => {
    const l = new Set([1]);
    expect(supersetRange(l, 1, 5)).toEqual([1, 2]); expect(supersetRange(l, 2, 5)).toEqual([1, 2]); expect(supersetRange(l, 3, 5)).toEqual([3, 3]);
  });
  it('covers a chain of three', () => { expect(supersetRange(new Set([0, 1]), 1, 4)).toEqual([0, 2]); });
});

describe('supersetStep', () => {
  // sets left per exercise after the set just finished
  const left = (m: Record<number, number>) => (j: number) => (m[j] ?? 0) > 0;
  it('goes straight to the partner after the first exercise', () => { expect(supersetStep([0, 1], 0, left({ 0: 2, 1: 3 }))).toEqual({ kind: 'next', to: 1 }); });
  it('rests after the last exercise, then returns to the first', () => { expect(supersetStep([0, 1], 1, left({ 0: 2, 1: 2 }))).toEqual({ kind: 'round', to: 0 }); });
  it('is done when no sets are left', () => { expect(supersetStep([0, 1], 1, left({}))).toEqual({ kind: 'done' }); });
  it('keeps going with the exercise that has more sets', () => {
    expect(supersetStep([0, 1], 0, left({ 0: 1, 1: 0 }))).toEqual({ kind: 'round', to: 0 });
    expect(supersetStep([0, 1], 1, left({ 0: 0, 1: 1 }))).toEqual({ kind: 'round', to: 1 });
  });
  it('walks through three exercises in order', () => {
    expect(supersetStep([2, 4], 2, left({ 2: 1, 3: 2, 4: 2 }))).toEqual({ kind: 'next', to: 3 });
    expect(supersetStep([2, 4], 3, left({ 2: 1, 3: 1, 4: 2 }))).toEqual({ kind: 'next', to: 4 });
    expect(supersetStep([2, 4], 4, left({ 2: 1, 3: 1, 4: 1 }))).toEqual({ kind: 'round', to: 2 });
  });
});

describe('detectSupersets', () => {
  it('links a pair described in the notes, once', () => {
    const l = detectSupersets([{ notes: 'Keep elbows in.' }, { notes: 'Superset — go straight into the next exercise.' }, { notes: 'Superset, part 2 — then rest.' }, {}]);
    expect([...l]).toEqual([1]);
  });
  it('never links the last exercise or a timed one', () => {
    expect(detectSupersets([{ notes: 'Superset' }]).size).toBe(0);
    expect(detectSupersets([{ notes: 'Superset' }, { timed: true }]).size).toBe(0);
  });
});

describe('toggleSuperset', () => {
  it('adds and removes a link without changing the original', () => {
    const a = new Set<number>(); const b = toggleSuperset(a, 1);
    expect(a.size).toBe(0); expect(b.has(1)).toBe(true); expect(toggleSuperset(b, 1).has(1)).toBe(false);
  });
});
