import { describe, it, expect } from 'vitest';
import { summariseClient, sortRows, teamTotals, type CoachClient } from './coachDashboard';

const NOW = Date.UTC(2026, 11, 10), DAY = 86400000;
const c = (over: Partial<CoachClient>): CoachClient => ({ uid: 'u', name: 'A', photo: null, lastActiveAt: null, streak: 0, workoutsAt: [], totalWorkouts: 0,
  program: { name: 'P', done: 1, total: 10 }, weightKg: null, ptTest: null, ...over });

describe('summariseClient', () => {
  it('counts workouts in 7 and 30 days', () => {
    const r = summariseClient(c({ workoutsAt: [NOW - DAY, NOW - 3 * DAY, NOW - 10 * DAY, NOW - 29 * DAY] }), NOW);
    expect(r.workouts7).toBe(2); expect(r.workouts30).toBe(4); expect(r.lastWorkoutAt).toBe(NOW - DAY); expect(r.attention).toBeNull();
  });
  it('flags slipping after a week off', () => { expect(summariseClient(c({ workoutsAt: [NOW - 9 * DAY] }), NOW).attention).toBe('slipping'); });
  it('flags inactive after two weeks off or never', () => {
    expect(summariseClient(c({ workoutsAt: [NOW - 20 * DAY] }), NOW).attention).toBe('inactive');
    expect(summariseClient(c({}), NOW).attention).toBe('inactive');
  });
  it('flags a client with no program before anything else', () => { expect(summariseClient(c({ program: null, workoutsAt: [NOW - DAY] }), NOW).attention).toBe('no-program'); });
  it('ignores timestamps in the future', () => { expect(summariseClient(c({ workoutsAt: [NOW + DAY] }), NOW).workouts7).toBe(0); });
});

describe('sortRows and teamTotals', () => {
  const rows = [
    summariseClient(c({ uid: 'ok', name: 'Ok', workoutsAt: [NOW - DAY] }), NOW),
    summariseClient(c({ uid: 'gone', name: 'Gone' }), NOW),
    summariseClient(c({ uid: 'slip', name: 'Slip', workoutsAt: [NOW - 8 * DAY] }), NOW),
  ];
  it('puts clients needing attention first', () => { expect(sortRows(rows).map((r) => r.uid)).toEqual(['gone', 'slip', 'ok']); });
  it('totals the team', () => { expect(teamTotals(rows)).toEqual({ clients: 3, activeThisWeek: 1, needAttention: 2, workouts7: 1 }); });
});
