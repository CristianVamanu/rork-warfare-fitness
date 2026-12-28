import { describe, it, expect } from 'vitest';
import { waterLevelY, waterShare } from './waterLevel';

describe('waterShare', () => {
  it('is the share of the goal, never past full', () => {
    expect(waterShare(0, 2500)).toBe(0);
    expect(waterShare(1250, 2500)).toBe(0.5);
    expect(waterShare(4000, 2500)).toBe(1);
  });
  it('is empty when there is no goal', () => {
    expect(waterShare(500, 0)).toBe(0);
    expect(waterShare(500, NaN)).toBe(0);
  });
});

describe('waterLevelY', () => {
  it('runs from the bottom to the tip and always rises', () => {
    expect(waterLevelY(0)).toBe(116);
    expect(waterLevelY(1)).toBe(4);
    let last = 200;
    for (let s = 0; s <= 1.0001; s += 0.02) { const y = waterLevelY(s); expect(y).toBeLessThan(last); last = y; }
  });
  it('stays inside the glass for odd input', () => {
    expect(waterLevelY(-1)).toBe(116);
    expect(waterLevelY(9)).toBe(4);
    expect(waterLevelY(NaN)).toBe(116);
  });
});
