import { describe, it, expect } from 'vitest';
import { goalFromWeight } from './goalFromWeight';

describe('goalFromWeight', () => {
  it('wanting to weigh less is fat loss, whatever the program', () => {
    expect(goalFromWeight(90, 80, 'strength')).toBe('lose-fat');
    expect(goalFromWeight(90, 80, 'build-muscle')).toBe('lose-fat');
  });
  it('wanting to weigh more is muscle gain, or strength on a strength program', () => {
    expect(goalFromWeight(70, 76, 'recomposition')).toBe('build-muscle');
    expect(goalFromWeight(70, 76, 'strength')).toBe('strength');
  });
  it('about the same weight is maintenance', () => {
    expect(goalFromWeight(80, 80.5, 'build-muscle')).toBe('recomposition');
    expect(goalFromWeight(80, 79, 'military-prep')).toBe('military-prep');
  });
  it('falls back to the program goal until both weights are in', () => {
    expect(goalFromWeight(NaN, 80, 'lose-fat')).toBe('lose-fat');
    expect(goalFromWeight(80, NaN, 'strength')).toBe('strength');
  });
});
