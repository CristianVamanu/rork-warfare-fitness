import { describe, expect, it } from 'vitest';
import { crossed, restingTick } from './ruler';

describe('weight ruler', () => {
  it('snaps to the nearest tick when let go without speed', () => {
    expect(restingTick(86.4, 0, 2.5, 300)).toBe(87.5);
    expect(restingTick(86.1, 0, 2.5, 300)).toBe(85);
  });
  it('a flick rolls on and still lands on a tick, inside the scale', () => {
    const v = restingTick(80, 100, 2.5, 300);
    expect(v).toBeGreaterThan(100);
    expect(v % 2.5).toBe(0);
    expect(restingTick(290, 900, 2.5, 300)).toBe(300);
    expect(restingTick(5, -900, 2.5, 300)).toBe(0);
  });
  it('tells a tick from a 10 kg mark, in both directions', () => {
    expect(crossed(81, 82, 2.5, 10)).toBe('none');
    expect(crossed(82, 83, 2.5, 10)).toBe('tick');
    expect(crossed(87.5, 90, 2.5, 10)).toBe('major');
    expect(crossed(90, 87.5, 2.5, 10)).toBe('major');
  });
});
