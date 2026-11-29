import { describe, it, expect } from 'vitest';
import { applyWorkout, challengeValue, challengeState, validateChallenge, type StrengthChallenge, type ChallengeEntry } from './challenges';

const day = 86400000, t0 = 1_800_000_000_000;
const ch = (type: StrengthChallenge['type'], exerciseId: string | null = 'bench'): StrengthChallenge => ({ id: 'c', title: 'Test', type, exerciseId, startAt: t0, endAt: t0 + 30 * day, teamOf: null, createdBy: 'a' });
const entry = (baseline: Record<string, number> = {}): ChallengeEntry => ({ uid: 'u', name: 'U', photo: null, joinedAt: t0 + day, baseline, best: {}, rankUps: 0, value: 0, review: false, updatedAt: 0 });
const lift = (exerciseId: string, score: number, o: Partial<{ rankUp: boolean; held: boolean; review: boolean }> = {}) => ({ exerciseId, score, rankUp: false, held: false, review: false, ...o });

describe('challenge scoring', () => {
  it('measures improvement from the rating at joining', () => {
    const e = applyWorkout(ch('improvement'), entry({ bench: 500 }), [lift('bench', 540)], t0 + 2 * day)!;
    expect(e.value).toBe(40);
    expect(applyWorkout(ch('improvement'), e, [lift('bench', 520)], t0 + 3 * day)!.value).toBe(40);
  });
  it('starts a newcomer from their first rating in the challenge, not from zero', () => {
    const first = applyWorkout(ch('improvement'), entry(), [lift('bench', 450)], t0 + 2 * day)!;
    expect(first.value).toBe(0);
    expect(applyWorkout(ch('improvement'), first, [lift('bench', 470)], t0 + 5 * day)!.value).toBe(20);
  });
  it('ignores workouts before joining, outside the window, on other lifts, or held', () => {
    const c = ch('highest');
    expect(applyWorkout(c, entry(), [lift('bench', 600)], t0 + day - 1)).toBeNull();
    expect(applyWorkout(c, entry(), [lift('bench', 600)], t0 + 31 * day)).toBeNull();
    expect(applyWorkout(c, entry(), [lift('squat', 600)], t0 + 2 * day)).toBeNull();
    expect(applyWorkout(c, entry(), [lift('bench', 600, { held: true })], t0 + 2 * day)).toBeNull();
    expect(applyWorkout(c, entry(), [lift('bench', 600)], t0 + 2 * day)!.value).toBe(600);
  });
  it('marks an entry for review when its rating is under review', () => expect(applyWorkout(ch('highest'), entry(), [lift('bench', 800, { review: true })], t0 + 2 * day)!.review).toBe(true));
  it('counts rank-ups in any lift', () => {
    const e = applyWorkout(ch('rankups', null), entry(), [lift('bench', 410, { rankUp: true }), lift('squat', 300, { rankUp: true }), lift('row', 250)], t0 + 2 * day)!;
    expect(e.value).toBe(2);
  });
  it('needs all three lifts for the three-lift total', () => {
    const c = ch('three_lift', null);
    const two = applyWorkout(c, entry(), [lift('bench', 500), lift('squat', 520), lift('pullup', 900)], t0 + 2 * day)!;
    expect(two.value).toBe(0);
    expect(applyWorkout(c, two, [lift('deadlift', 600)], t0 + 3 * day)!.value).toBe(1620);
  });
  it('computes values directly', () => {
    expect(challengeValue(ch('improvement'), { baseline: { bench: 500 }, best: { bench: 480 }, rankUps: 0 })).toBe(0);
    expect(challengeValue(ch('highest'), { baseline: {}, best: {}, rankUps: 0 })).toBe(0);
  });
});

describe('challenge set-up', () => {
  it('knows its state', () => {
    expect(challengeState(ch('highest'), t0 - 1)).toBe('upcoming');
    expect(challengeState(ch('highest'), t0 + day)).toBe('live');
    expect(challengeState(ch('highest'), t0 + 31 * day)).toBe('ended');
  });
  it('validates what an admin enters', () => {
    const ok = { title: 'December bench', type: 'improvement', exerciseId: 'bench', startAt: t0, endAt: t0 + 30 * day };
    expect(validateChallenge(ok, ['bench'])).toEqual([]);
    expect(validateChallenge({ ...ok, title: 'x' }, ['bench'])).toHaveLength(1);
    expect(validateChallenge({ ...ok, exerciseId: 'legpress' }, ['bench'])).toHaveLength(1);
    expect(validateChallenge({ ...ok, type: 'rankups', exerciseId: null }, ['bench'])).toEqual([]);
    expect(validateChallenge({ ...ok, endAt: t0 - 1 }, ['bench'])).toHaveLength(1);
    expect(validateChallenge({ ...ok, endAt: t0 + 200 * day }, ['bench'])).toHaveLength(1);
  });
});
