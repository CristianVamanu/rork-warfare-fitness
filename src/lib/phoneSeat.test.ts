import { describe, expect, it } from 'vitest';
import { seat } from './phoneSeat';

describe('seat', () => {
  it('always fills the five seats, whichever phone is in front', () => {
    for (let front = 0; front < 5; front++) {
      expect(seat(front, front)).toBe(0);
      expect([0, 1, 2, 3, 4].map((i) => seat(i, front)).sort((a, b) => a - b)).toEqual([-2, -1, 0, 1, 2]);
    }
  });
});
