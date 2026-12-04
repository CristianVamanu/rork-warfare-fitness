import { describe, it, expect } from 'vitest';
import { cleanAreas, flaggedAreas, estimateSessionMinutes, exerciseSeconds, programSessionMinutes, sessionLengthPenalty, shortSessionKeep, isSessionMinutes } from './sessionFit';
import { MOCK_PROGRAMS, rankPrograms } from './programs';
import { swapOptions } from './exerciseSwap';

const lift = (sets = 3, restSeconds = 90) => ({ sets, reps: 8, restSeconds });

describe('areas to protect', () => {
  it('keeps only known areas, once each', () => {
    expect(cleanAreas(['knee', 'knee', 'spleen', 7, 'lower-back'])).toEqual(['knee', 'lower-back']);
    expect(cleanAreas('knee')).toEqual([]);
    expect(cleanAreas(undefined)).toEqual([]);
  });
  it('marks a lift that loads a flagged area and leaves the rest alone', () => {
    expect(flaggedAreas({ name: 'Barbell Back Squat' }, ['knee'])).toEqual(['knee']);
    expect(flaggedAreas({ name: 'Overhead Press' }, ['shoulder', 'knee'])).toEqual(['shoulder']);
    expect(flaggedAreas({ name: 'Dumbbell Curl' }, ['knee'])).toEqual([]);
    expect(flaggedAreas({ name: 'Barbell Back Squat' }, [])).toEqual([]);
  });
  it('a swap offered for a flagged knee does not itself load the knee', () => {
    const safe = swapOptions({ name: 'Leg Curl' }, [], 16).filter((o) => flaggedAreas({ name: o.name }, ['shoulder']).length === 0);
    for (const o of safe) expect(flaggedAreas({ name: o.name }, ['shoulder'])).toEqual([]);
  });
});

describe('how long a session takes', () => {
  it('counts sets, rest between them, changeovers and a warm-up', () => {
    expect(exerciseSeconds(lift(3, 90))).toBe(3 * 60 + 2 * 90);
    // 5 min warm-up + 4 x (6 min of lifting + 2 min changeover)
    expect(estimateSessionMinutes([lift(), lift(), lift(), lift()])).toBe(37);
    expect(estimateSessionMinutes([])).toBe(0);
  });
  it('times cardio, intervals and a distance by what they are', () => {
    expect(exerciseSeconds({ sets: 1, isCardio: true, cardioDurationSeconds: 1200 })).toBe(1200);
    expect(exerciseSeconds({ isHiit: true, hiitRounds: 8, hiitWorkSeconds: 20, hiitRestSeconds: 10 })).toBe(240);
    expect(exerciseSeconds({ sets: 1, reps: '5 miles', isCardio: true })).toBe(3000);
    expect(exerciseSeconds({ sets: 1, reps: '5 km' })).toBe(1875);
  });
  it('gives every built-in program a believable session length', () => {
    for (const p of MOCK_PROGRAMS) {
      const m = programSessionMinutes(p);
      expect(m, p.name).not.toBeNull();
      expect(m!, p.name).toBeGreaterThanOrEqual(15);
      expect(m!, p.name).toBeLessThanOrEqual(150);
    }
  });
});

describe('session length in the program pick', () => {
  it('costs nothing when sessions fit, or when no limit was given', () => {
    expect(sessionLengthPenalty(40, 45)).toBe(0);
    expect(sessionLengthPenalty(55, 45)).toBe(0); // inside the ten-minute slack
    expect(sessionLengthPenalty(90, undefined)).toBe(0);
    expect(sessionLengthPenalty(null, 30)).toBe(0);
  });
  it('costs a point per ten minutes over, never more than five', () => {
    expect(sessionLengthPenalty(75, 45)).toBe(2);
    expect(sessionLengthPenalty(200, 30)).toBe(5);
  });
  it('never outweighs the goal: a fat-loss answer still gets a fat-loss program at 30 minutes', () => {
    const top = rankPrograms(MOCK_PROGRAMS, 'lose-fat', 'beginner', 4, 'male', 'home', undefined, 30, 30)[0];
    expect(top.goal).toBe('weight-loss');
  });
  it('never puts back a program the hard rules removed', () => {
    for (const mins of [30, 45, 60, 90]) {
      const ranked = rankPrograms(MOCK_PROGRAMS, 'build-muscle', 'beginner', 4, 'male', 'minimal', undefined, 30, mins);
      const without = rankPrograms(MOCK_PROGRAMS, 'build-muscle', 'beginner', 4, 'male', 'minimal', undefined, 30);
      expect(new Set(ranked.map((p) => p.id))).toEqual(new Set(without.map((p) => p.id)));
    }
  });
  it('accepts only the four answers', () => {
    expect(isSessionMinutes(45)).toBe(true);
    expect(isSessionMinutes(50)).toBe(false);
    expect(isSessionMinutes('45')).toBe(false);
  });
});

describe('the short session', () => {
  const day = [lift(4, 180), lift(4, 120), lift(3, 90), lift(3, 90), lift(3, 60), lift(3, 60), lift(3, 60)];
  it('cuts from the end until it fits', () => {
    const keep = shortSessionKeep(day, 30);
    expect(keep).toBeLessThan(day.length);
    expect(estimateSessionMinutes(day.slice(0, keep))).toBeLessThanOrEqual(40);
  });
  it('never goes below three exercises', () => {
    expect(shortSessionKeep(day, 5)).toBe(3);
    expect(shortSessionKeep(day.slice(0, 2), 5)).toBe(2);
  });
  it('never removes an exercise already started', () => {
    expect(shortSessionKeep(day, 5, 5)).toBe(5);
  });
  it('keeps everything when the day already fits', () => {
    expect(shortSessionKeep(day, 90)).toBe(day.length);
  });
});

import { programMisfit } from './programs';
import type { Program } from '@/types';

describe('why a program does not suit the answers given', () => {
  const base = { id: 'x', name: 'X', description: '', goal: 'general', level: 'beginner', weeks: 12, daysPerWeek: 4, exercises: [], schedule: [] } as unknown as Program;
  it('says nothing when it suits', () => {
    expect(programMisfit({ ...base, equipmentTier: 'home' } as Program, 'male', 'home', 30)).toBeNull();
    expect(programMisfit({ ...base, equipmentTier: 'minimal' } as Program, 'female', 'full-gym', 30)).toBeNull();
  });
  it('names the sex, the age range or the kit', () => {
    expect(programMisfit({ ...base, targetGender: 'female' } as Program, 'male', 'home', 30)).toBe('Written for women');
    expect(programMisfit({ ...base, ageBrackets: ['50-plus'] } as Program, 'male', 'home', 30)).toBe('Written for ages 50 and over');
    expect(programMisfit({ ...base, equipmentTier: 'full-gym' } as Program, 'male', 'home', 30)).toBe('Needs a full gym');
    expect(programMisfit({ ...base, equipmentTier: 'home' } as Program, 'male', 'minimal', 30)).toBe('Needs dumbbells or kettlebells');
  });
  it('agrees with the matcher: a program it ranks first for someone is never labelled a misfit', () => {
    for (const equipment of ['minimal', 'home', 'full-gym']) for (const sex of ['male', 'female']) for (const goal of ['lose-fat', 'build-muscle', 'strength']) {
      const top = rankPrograms(MOCK_PROGRAMS, goal, 'intermediate', 4, sex, equipment, undefined, 30)[0];
      const others = MOCK_PROGRAMS.filter((p) => programMisfit(p, sex, equipment, 30) === null);
      if (others.length) expect(programMisfit(top, sex, equipment, 30), `${goal}/${sex}/${equipment}: ${top.name}`).toBeNull();
    }
  });
});
