import { describe, it, expect } from 'vitest';
import { DEFAULT_STRENGTH_CONFIG as C, epley1RM, effectiveReps, matchExercise, scoreSet, rankIndex, qualifyingSets, overallIndex, bwBand, loadForScore, validateConfig, scoreFromNormalised, toKg } from './engine';

const bench = C.exercises.bench, pull = C.exercises.pullup, push = C.exercises.pushup;
const s = (m: typeof bench, sex: 'male' | 'female', bw: number, weightKg: number, reps: number, rir?: number) => {
  const r = scoreSet(m, sex, bw, { weightKg, reps, rir }, C);
  if (!r.ok) throw new Error(r.reason);
  return r;
};

describe('estimated 1RM', () => {
  it('matches Epley', () => {
    expect(epley1RM(100, 5)).toBeCloseTo(116.67, 2);
    expect(epley1RM(100, 8)).toBeCloseTo(126.67, 2);
    expect(epley1RM(100, 10)).toBeCloseTo(133.33, 2);
  });
  it('caps reps at 30', () => expect(epley1RM(50, 80)).toBe(epley1RM(50, 30)));
  it('counts reps in reserve up to the cap only', () => {
    expect(effectiveReps(5, 2, 3)).toBe(7);
    expect(effectiveReps(5, 8, 3)).toBe(8);
    expect(effectiveReps(5, undefined, 3)).toBe(5);
    expect(s(bench, 'male', 80, 100, 5, 2).score).toBeGreaterThan(s(bench, 'male', 80, 100, 5, 0).score);
  });
});

describe('matching', () => {
  it('maps logged names to models', () => {
    expect(matchExercise('Barbell Bench Press', C)?.id).toBe('bench');
    expect(matchExercise('Pull-ups', C)?.id).toBe('pullup');
    expect(matchExercise('Classic Barbell Squat', C)?.id).toBe('squat');
    expect(matchExercise('Bent Over Barbell Row', C)?.id).toBe('row');
  });
  it('leaves machines and dumbbells unranked', () => {
    expect(matchExercise('Dumbbell Bench Press', C)).toBeNull();
    expect(matchExercise('Leg Press', C)).toBeNull();
    expect(matchExercise('Incline Bench Press', C)).toBeNull();
  });
});

describe('scoring', () => {
  it('is deterministic and versioned', () => {
    const a = s(bench, 'male', 75, 100, 5), b = s(bench, 'male', 75, 100, 5);
    expect(a).toEqual(b); expect(a.version).toBe(C.version); expect(a.e1rmKg).toBeCloseTo(116.7, 1);
  });
  it('never drops when the lift goes up, at any bodyweight', () => {
    for (const sex of ['male', 'female'] as const) for (const bw of [40, 60, 80, 110, 160]) for (const m of Object.values(C.exercises)) {
      let prev = 0;
      for (let w = 1; w <= 400; w += 3) {
        const r = scoreSet(m, sex, bw, m.metric === 'reps' ? { weightKg: 0, reps: w } : { weightKg: w, reps: 3 }, C);
        if (!r.ok) continue;
        expect(r.score).toBeGreaterThanOrEqual(prev); prev = r.score;
        expect(r.score).toBeGreaterThanOrEqual(1); expect(r.score).toBeLessThanOrEqual(1000);
      }
    }
  });
  it('rates the same lift higher for a lighter lifter, but not in proportion to bodyweight', () => {
    const light = s(bench, 'male', 60, 100, 1), heavy = s(bench, 'male', 110, 100, 1);
    expect(light.score).toBeGreaterThan(heavy.score);
    // Same bodyweight multiple: the heavier lifter is doing more, so scores higher.
    expect(s(bench, 'male', 110, 110, 1).score).toBeGreaterThan(s(bench, 'male', 60, 60, 1).score);
  });
  it('uses a separate curve for women', () => expect(s(bench, 'female', 60, 60, 1).score).toBeGreaterThan(s(bench, 'male', 60, 60, 1).score));
  it('hits the anchors for the reference lifter', () => {
    expect(s(bench, 'male', 80, 40, 1).score).toBeGreaterThanOrEqual(200); // 40 x 1.033 = 0.52 x bw
    expect(rankIndex(s(bench, 'male', 80, 80 * 2.0 / (1 + 1 / 30), 1).score, C.ranks)).toBe(8);
  });
  it('rank boundaries do not overlap', () => {
    expect(rankIndex(199, C.ranks)).toBe(0); expect(rankIndex(200, C.ranks)).toBe(1);
    expect(rankIndex(899, C.ranks)).toBe(7); expect(rankIndex(900, C.ranks)).toBe(8); expect(rankIndex(1000, C.ranks)).toBe(8);
    expect(scoreFromNormalised(0, bench.anchors.male)).toBe(1);
  });
  it('reports the distance to the next rank', () => {
    const r = s(bench, 'male', 80, 100, 1);
    expect(r.toNext).toBe(C.ranks[r.rank + 1].min - r.score);
  });
  it('scores bodyweight lifts on total load', () => {
    expect(s(pull, 'male', 80, 0, 5).score).toBeGreaterThan(s(pull, 'male', 80, 0, 1).score);
    expect(s(pull, 'male', 80, 20, 5).score).toBeGreaterThan(s(pull, 'male', 80, 0, 5).score);
    expect(s(pull, 'male', 80, 20, 5).e1rmKg).toBeCloseTo(100 * (1 + 5 / 30) - 80, 1);
    // The same added load is worth more on a lighter body.
    expect(s(pull, 'male', 60, 20, 5).score).toBeGreaterThan(s(pull, 'male', 100, 20, 5).score);
  });
  it('scores push-ups on reps, without needing bodyweight', () => {
    const r = scoreSet(push, 'male', undefined, { weightKg: 0, reps: 40 }, C);
    expect(r.ok && r.e1rmKg).toBe(null);
    expect(r.ok && r.score).toBeGreaterThan(400);
  });
  it('refuses to invent a score', () => {
    expect(scoreSet(null, 'male', 80, { weightKg: 100, reps: 5 }, C)).toEqual({ ok: false, reason: 'unsupported' });
    expect(scoreSet(bench, undefined, 80, { weightKg: 100, reps: 5 }, C)).toEqual({ ok: false, reason: 'missing_sex' });
    expect(scoreSet(bench, 'male', undefined, { weightKg: 100, reps: 5 }, C)).toEqual({ ok: false, reason: 'missing_bodyweight' });
    expect(scoreSet(bench, 'male', 10, { weightKg: 100, reps: 5 }, C)).toEqual({ ok: false, reason: 'missing_bodyweight' });
    expect(scoreSet(bench, 'male', 80, { weightKg: 0, reps: 5 }, C)).toEqual({ ok: false, reason: 'invalid_set' });
    expect(scoreSet(bench, 'male', 80, { weightKg: 100, reps: 0 }, C)).toEqual({ ok: false, reason: 'invalid_set' });
  });
  it('flags results far past the top anchor', () => {
    expect(s(bench, 'male', 80, 100, 5).implausible).toBe(false);
    expect(s(bench, 'male', 60, 300, 10).implausible).toBe(true);
  });
  it('handles very high reps without running away', () => expect(s(bench, 'male', 80, 60, 100).score).toBe(s(bench, 'male', 80, 60, 30).score));
});

describe('qualifying sets', () => {
  it('for older records without the toggle, drops light sets, skipped and empty sets, and converts pounds', () => {
    const sets = [{ weight: 45, reps: 10, completed: true }, { weight: 225, reps: 5, completed: true }, { weight: 225, reps: 5, completed: false }, { weight: 0, reps: 5, completed: true }];
    const q = qualifyingSets(bench, sets, 'lbs', C);
    expect(q.map((x) => x.index)).toEqual([1]);
    expect(q[0].weightKg).toBeCloseTo(toKg(225, 'lbs'), 5);
  });
  it('trusts the warm-up toggle when the workout has one, light working sets included', () => {
    const sets = [{ weight: 100, reps: 5, completed: true, warmup: true }, { weight: 100, reps: 5, completed: true, warmup: false }, { weight: 40, reps: 20, completed: true, warmup: false, rir: 2 }];
    const q = qualifyingSets(bench, sets, 'kg', C);
    expect(q.map((x) => x.index)).toEqual([1, 2]);
    expect(q[1].rir).toBe(2);
  });
  it('a workout saved without the warm-up switch falls back to the 60% rule, reps in reserve kept', () => {
    const sets = [{ weight: 40, reps: 10, completed: true }, { weight: 60, reps: 8, completed: true }, { weight: 100, reps: 5, completed: true, rir: 1 }, { weight: 95, reps: 6, completed: true }];
    const q = qualifyingSets(bench, sets, 'kg', C);
    expect(q.map((x) => x.index)).toEqual([1, 2, 3]);
    expect(q[1].rir).toBe(1);
  });
  it('applies reps in reserve the same way for every loaded lift, capped', () => {
    for (const m of [bench, C.exercises.squat, pull]) {
      expect(s(m, 'male', 80, 60, 5, 2).score).toBe(s(m, 'male', 80, 60, 7).score);
      expect(s(m, 'male', 80, 60, 5, 4).score).toBe(s(m, 'male', 80, 60, 8).score);
    }
    expect(s(push, 'male', 80, 0, 20, 3).score).toBe(s(push, 'male', 80, 0, 20).score);
  });
  it('keeps bodyweight sets with no added load', () => expect(qualifyingSets(pull, [{ weight: 0, reps: 8, completed: true }], 'kg', C)).toHaveLength(1));
});

describe('overall index', () => {
  it('needs several different lifts', () => {
    expect(overallIndex({ bench: 600 }, C)).toBeNull();
    expect(overallIndex({ bench: 600, squat: 500 }, C)).toBeNull();
    expect(overallIndex({ bench: 600, squat: 500, deadlift: 700 }, C)).toBe(600);
  });
  it('ignores lifts outside the compound set', () => expect(overallIndex({ bench: 600, pushup: 900, dip: 900 }, C)).toBeNull());
});

describe('helpers', () => {
  it('bands bodyweight', () => { expect(bwBand(45)).toBe('u50'); expect(bwBand(75)).toBe('70-80'); expect(bwBand(80)).toBe('80-90'); expect(bwBand(140)).toBe('125+'); });
  it('inverts the score for the ladder', () => {
    const kg = loadForScore(bench, 'male', 80, 600, C)!;
    expect(scoreSet(bench, 'male', 80, { weightKg: kg / (1 + 1 / 30), reps: 1 }, C)).toMatchObject({ score: 600 });
  });
  it('accepts the default config and rejects broken ones', () => {
    expect(validateConfig(C)).toEqual([]);
    const bad = structuredClone(C); bad.ranks[3].min = 250; bad.exercises.bench.anchors.male.a900 = 0.2;
    expect(validateConfig(bad).length).toBeGreaterThanOrEqual(2);
  });
});
