import { describe, it, expect } from 'vitest';
import { existsSync } from 'fs';
import { CALL_PROGRAMS, matchCall, type CallGoal, type CallPlace } from './callMatch';

const ALL = Object.values(CALL_PROGRAMS).map((p) => p.slug);
describe('matchCall', () => {
  it('finds a program for every set of answers', () => {
    for (const why of ['time', 'plan', 'quit']) for (const goal of ['fat', 'muscle', 'fit'] as CallGoal[]) for (const place of ['home', 'gym'] as CallPlace[]) for (const training of [true, false])
      expect(matchCall({ why, goal, place, training }, ALL)).toBeTruthy();
  });
  it('gives the short program to someone with no time', () => {
    expect(matchCall({ why: 'time', goal: 'fit', place: 'home', training: false }, ALL)?.slug).toBe('30-min-home-program');
    expect(matchCall({ why: 'plan', goal: 'fit', place: 'home', training: false }, ALL)?.slug).toBe('home-front');
  });
  it('never shows a program that is not on offer', () => {
    expect(matchCall({ why: 'plan', goal: 'muscle', place: 'gym', training: true }, ['drop-5'])).toBeNull();
  });
  it('has artwork for every program', () => {
    for (const s of ALL) expect(existsSync(`public/call/${s}.jpg`)).toBe(true);
  });
});
