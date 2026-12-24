import { describe, it, expect } from 'vitest';
import { pickCard, pickOrder, goalCards, pickFilters, ringOffset } from './freePlanPick';

const p = (name: string, level: 'beginner' | 'intermediate' | 'advanced', extra = {}) => ({ id: name, name, level, daysPerWeek: 4, ...extra });

describe('pickCard', () => {
  it('uses the written line and adds the level filter', () => {
    const c = pickCard(p('Drop 5', 'beginner', { goal: 'weight-loss' }), '/free-plan/drop-5');
    expect(c.line).toBe('Weight loss at home');
    expect(c.meta).toBe('Beginner, 4 days a week');
    expect(c.tags.sort()).toEqual(['beginner', 'fat', 'home']);
  });
  it('falls back to the goal for a program it has never seen', () => {
    const c = pickCard(p('Brand New', 'advanced', { goal: 'hypertrophy', targetGender: 'female' }), '/x');
    expect(c.line).toBe('Build muscle');
    expect(c.tags.sort()).toEqual(['muscle', 'women']);
    expect(pickCard(p('No Goal', 'beginner'), '/x').line).toBe('All-round fitness');
  });
});

describe('pickOrder', () => {
  it('puts beginner programs first and drops nothing', () => {
    const got = pickOrder([p('Rangers S.U.R.T', 'intermediate'), p('Legion Endurance', 'advanced'), p('Mystery', 'beginner'), p('Drop 5', 'beginner')]).map((x) => x.name);
    expect(got).toEqual(['Drop 5', 'Mystery', 'Rangers S.U.R.T', 'Legion Endurance']);
  });
});

describe('pickFilters', () => {
  it('hides filters that would show nothing', () => {
    expect(pickFilters([pickCard(p('Drop 5', 'beginner'), '/x')]).map((f) => f.key)).toEqual(['all', 'beginner', 'fat', 'home']);
  });
});

describe('ringOffset', () => {
  it('goes the short way round, also after many turns', () => {
    expect(ringOffset(15, 0, 16, true)).toBe(-1);
    expect(ringOffset(1, 32, 16, true)).toBe(1);
    expect(ringOffset(0, -17, 16, true)).toBe(1);
    expect(ringOffset(3, 0, 4, false)).toBe(3);
  });
});

describe('a goal asked for by a link', () => {
  const cards = [{ ...pickCard(p('Forge of Sparta', 'intermediate'), '/a'), goal: 'strength' }, { ...pickCard(p('Legion Endurance', 'advanced'), '/b'), goal: 'endurance' }];
  it('adds its filter only when asked, and shows only that goal', () => {
    expect(pickFilters(cards).some((f) => f.key === 'strength')).toBe(false);
    expect(pickFilters(cards, 'strength').some((f) => f.key === 'strength')).toBe(true);
    expect(goalCards(cards, 'athletic').map((c) => c.name)).toEqual(['Legion Endurance']);
    expect(goalCards(cards, 'nonsense')).toHaveLength(2);
  });
});
