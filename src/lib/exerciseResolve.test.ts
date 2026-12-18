import { describe, it, expect } from 'vitest';
import { validPicks } from './exerciseResolve';

const lib = [{ name: 'Lever Seated Hip Abduction', videoUrl: 'a.mp4' }, { name: 'No Video Yet', videoUrl: '' }];
describe('validPicks', () => {
  it('keeps picks that are real library names, case-insensitively', () => {
    expect(validPicks(['Hip Abduction Machine'], { 'Hip Abduction Machine': 'lever seated hip abduction' }, lib))
      .toEqual({ 'Hip Abduction Machine': lib[0] });
  });
  it('drops invented names, nulls, entries with no video and names not asked for', () => {
    expect(validPicks(['A', 'B', 'C'], { A: 'Made Up Lift', B: null, C: 'No Video Yet', D: 'Lever Seated Hip Abduction' }, lib)).toEqual({});
    expect(validPicks(['A'], 'garbage', lib)).toEqual({});
  });
});
