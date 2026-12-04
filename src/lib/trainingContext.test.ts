import { describe, it, expect } from 'vitest';
import { trainingContext } from './trainingContext';
import { lastDays, type DayMap } from './healthTrends';
import { suggest } from './progression';
import type { HealthDaySummary } from './native/health';

const now = new Date(2026, 2, 20, 9, 0, 0);
const dates = lastDays(15, now);
const today = dates[14], yesterday = dates[13];
const day = (date: string, extra: Partial<HealthDaySummary>): HealthDaySummary => ({ date, source: 'healthkit', ...extra });
/** Fourteen ordinary nights, then whatever today and yesterday carry. */
const history = (todayExtra: Partial<HealthDaySummary> = {}, yesterdayExtra: Partial<HealthDaySummary> = {}): DayMap => {
  const m: DayMap = new Map();
  dates.slice(0, 14).forEach((d) => m.set(d, day(d, { sleepMinutes: 450, restingHeartRate: 55, ...(d === yesterday ? yesterdayExtra : {}) })));
  m.set(today, day(today, { sleepMinutes: 450, restingHeartRate: 55, ...todayExtra }));
  return m;
};
const sets = (w: number, ...reps: number[]) => reps.map((r) => ({ weight: w, reps: r }));

describe('trainingContext', () => {
  it('is empty without watch data or on an ordinary day', () => {
    expect(trainingContext(new Map(), now)).toEqual({});
    expect(trainingContext(history(), now)).toEqual({});
  });

  it('flags a low-readiness day and says why', () => {
    const c = trainingContext(history({ sleepMinutes: 240, restingHeartRate: 62 }), now);
    expect(c.lowReadiness).toBe('sleep 3h 30m under your usual');
    expect(c.legLoad).toBeUndefined();
  });

  it('flags long leg cardio today or yesterday, not short or old sessions or walks', () => {
    expect(trainingContext(history({}, { workouts: [{ type: 'running', minutes: 60 }] }), now).legLoad).toBe('60 min run yesterday');
    expect(trainingContext(history({ workouts: [{ type: 'Cycling', minutes: 30 }, { type: 'cycling', minutes: 20 }] }), now).legLoad).toBe('50 min ride today');
    expect(trainingContext(history({ workouts: [{ type: 'running', minutes: 20 }] }), now).legLoad).toBeUndefined();
    expect(trainingContext(history({ workouts: [{ type: 'walking', minutes: 120 }, { type: 'traditionalStrengthTraining', minutes: 70 }] }), now).legLoad).toBeUndefined();
    const old = history(); old.set(dates[11], day(dates[11], { sleepMinutes: 450, workouts: [{ type: 'running', minutes: 90 }] }));
    expect(trainingContext(old, now).legLoad).toBeUndefined();
  });
});

describe('progression with watch context', () => {
  it('holds instead of adding on a low-readiness day', () => {
    const s = suggest('Bench Press', 5, [sets(80, 5, 5, 5)], 'kg', { lowReadiness: 'sleep 2h 00m under your usual' })!;
    expect(s).toMatchObject({ kind: 'hold', weight: 80, reps: 5 });
    expect(s.reason).toBe('Sleep 2h 00m under your usual. Hold 80 kg today and add weight next time.');
  });

  it('leg cardio holds lower-body lifts only', () => {
    const o = { legLoad: '60 min run yesterday' };
    expect(suggest('Back Squat', 5, [sets(100, 5, 5, 5)], 'kg', o)).toMatchObject({ kind: 'hold', weight: 100 });
    expect(suggest('Bench Press', 5, [sets(80, 5, 5, 5)], 'kg', o)).toMatchObject({ kind: 'increase', weight: 82.5 });
  });

  it('changes nothing when the member was not due an increase', () => {
    const o = { lowReadiness: 'x', legLoad: 'y' };
    expect(suggest('Back Squat', 8, [sets(100, 8, 7, 6)], 'kg', o)).toMatchObject({ kind: 'repeat', weight: 100, reps: 7 });
    expect(suggest('Bench Press', 8, [sets(90, 5, 5, 4), sets(90, 6, 6, 5)], 'kg', o)).toMatchObject({ kind: 'deload', weight: 80 });
  });
});
