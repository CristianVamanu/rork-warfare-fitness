import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { changedDays, markSent, forgetSent, dayFingerprint } from './healthSent';

const mem = new Map<string, string>();
beforeEach(() => {
  mem.clear();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } };
  forgetSent();
});

const base = { date: '2026-12-06', source: 'healthkit', steps: 4000, sleepMinutes: 420, avgHeartRate: 62, restingHeartRate: 53, weightKg: 82.5, activeKcal: 300, totalKcal: 2400, minHeartRate: 48, hrvMs: 60, deepMinutes: 80, remMinutes: 90, lightMinutes: 250, awakeMinutes: 20, workouts: [{ type: 'run', minutes: 30, start: '2026-12-06T07:00:00.000Z', kcal: 280, source: 'Watch' }] };

describe('what was last sent', () => {
  it('nothing remembered: every day is sent (first sync)', () => {
    expect(changedDays('a', [base, { ...base, date: '2026-12-05' }])).toHaveLength(2);
  });
  it('an unchanged day is not sent again, however the fields are ordered', () => {
    markSent('a', [base]);
    expect(changedDays('a', [base])).toEqual([]);
    const reordered = Object.fromEntries(Object.entries(base).reverse()) as typeof base;
    expect(changedDays('a', [reordered])).toEqual([]);
    expect(changedDays('a', [{ ...base, hrvMs: undefined as unknown as number }])).toHaveLength(1);
  });

  // The fields come from the server's own schema, so a metric added there later is covered here too.
  const schema = readFileSync('src/app/api/health/sync/route.ts', 'utf8');
  const dayBlock = schema.slice(schema.indexOf('const Day = z.object({'), schema.indexOf('const Body ='));
  const fields = [...dayBlock.matchAll(/^\s{2}(\w+):/gm)].map((m) => m[1]).filter((f) => f !== 'date');
  it('the test knows every metric the server stores', () => {
    expect(fields.length).toBeGreaterThanOrEqual(15);
    for (const f of fields) expect(Object.keys(base)).toContain(f);
  });
  it.each(fields)('a change to %s alone is detected', (field) => {
    markSent('a', [base]);
    const v = (base as Record<string, unknown>)[field];
    const next = typeof v === 'number' ? v + 1 : field === 'source' ? 'healthconnect' : [...(v as object[]), { type: 'walk', minutes: 10, start: '2026-12-06T09:00:00.000Z' }];
    expect(changedDays('a', [{ ...base, [field]: next }])).toHaveLength(1);
  });
  it('a change inside a workout, a field appearing and a field disappearing are all changes', () => {
    markSent('a', [base]);
    expect(changedDays('a', [{ ...base, workouts: [{ ...base.workouts[0], minutes: 31 }] }])).toHaveLength(1);
    const { hrvMs: _gone, ...without } = base;
    expect(changedDays('a', [without as typeof base])).toHaveLength(1);
    markSent('a', [without]);
    expect(changedDays('a', [base])).toHaveLength(1);
  });

  it('a failed send is retried: a day is only remembered once marked', () => {
    const changed = { ...base, steps: 5000 };
    expect(changedDays('a', [changed])).toHaveLength(1); // sent, the request fails, markSent is not called
    expect(changedDays('a', [changed])).toHaveLength(1); // next tick: still to send
    markSent('a', [changed]);
    expect(changedDays('a', [changed])).toEqual([]);
  });

  it('account isolation: another account on the same phone sends everything, and the first account\'s record survives', () => {
    markSent('a', [base]);
    expect(changedDays('b', [base])).toHaveLength(1);
    markSent('b', [base]);
    expect(changedDays('b', [base])).toEqual([]);
    // back to the first account: the stored record is for b, so a sends again (safe side)
    expect(changedDays('a', [base])).toHaveLength(1);
  });

  it('survives an app restart, and unreadable or blocked storage means "send everything"', () => {
    markSent('a', [base]);
    const saved = mem.get('wf-health-sent:v1')!;
    forgetSent(); mem.set('wf-health-sent:v1', saved);
    expect(changedDays('a', [base])).toEqual([]);
    forgetSent(); mem.set('wf-health-sent:v1', '{not json');
    expect(changedDays('a', [base])).toHaveLength(1);
    forgetSent(); delete (globalThis as { localStorage?: unknown }).localStorage;
    expect(changedDays('a', [base])).toHaveLength(1);
    markSent('a', [base]); // memory copy still works this session
    expect(changedDays('a', [base])).toEqual([]);
  });

  it('forgets days older than 45 days', () => {
    markSent('a', [{ ...base, date: '2026-10-01' }, base], Date.parse('2026-12-06T12:00:00Z'));
    expect(JSON.parse(mem.get('wf-health-sent:v1')!).days).toEqual({ '2026-12-06': dayFingerprint(base) });
  });
});
