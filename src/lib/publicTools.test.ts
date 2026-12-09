import { describe, it, expect } from 'vitest';
import { oneRepMax, loadForReps, roundLoad, feetInchesToCm, PUBLIC_TOOLS } from './publicTools';

describe('oneRepMax', () => {
  it('returns the weight itself for a single', () => { expect(oneRepMax(140, 1)).toBe(140); });
  it('uses Epley above one rep', () => { expect(oneRepMax(100, 5)).toBeCloseTo(116.67, 2); });
  it('caps reps at 30', () => { expect(oneRepMax(50, 60)).toBe(oneRepMax(50, 30)); });
  it('is zero for junk', () => {
    expect(oneRepMax(0, 5)).toBe(0);
    expect(oneRepMax(100, 0)).toBe(0);
    expect(oneRepMax(NaN, 5)).toBe(0);
  });
});

describe('loadForReps', () => {
  it('inverts oneRepMax', () => {
    for (const r of [1, 3, 5, 8, 12]) expect(oneRepMax(loadForReps(150, r), r)).toBeCloseTo(150, 6);
  });
});

describe('helpers', () => {
  it('rounds to plates', () => {
    expect(roundLoad(101.2, 'kg')).toBe(100);
    expect(roundLoad(223, 'lbs')).toBe(225);
  });
  it('converts feet and inches', () => { expect(feetInchesToCm(5, 10)).toBeCloseTo(177.8, 1); });
  it('has unique slugs', () => { expect(new Set(PUBLIC_TOOLS.map((t) => t.slug)).size).toBe(PUBLIC_TOOLS.length); });
});
