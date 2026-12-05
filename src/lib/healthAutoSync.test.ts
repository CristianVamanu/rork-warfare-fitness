import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/native/health', () => ({ syncHealth: vi.fn() }));
vi.mock('@/lib/useHealthHistory', () => ({ syncWindow: () => 3, markBackfilled: vi.fn() }));

import { runHealthSync, healthSyncDue, healthLastSyncAt, resetHealthSyncClock, healthLastToday, HEALTH_RESYNC_MS } from './healthAutoSync';

const user = { uid: 'u1' } as never;

describe('runHealthSync', () => {
  it('two callers at once share one read of the phone', async () => {
    let release!: (v: null) => void; const sync = vi.fn(() => new Promise<null>((ok) => { release = ok; }));
    const a = runHealthSync(user, { sync, window: () => 3, mark: () => {} }), b = runHealthSync(user, { sync, window: () => 3, mark: () => {} });
    release(null); await Promise.all([a, b]);
    expect(sync).toHaveBeenCalledTimes(1);
  });
  it('marks the daily 30-day read only when it was one, and remembers today', async () => {
    const mark = vi.fn(), today = { date: '2026-12-05', steps: 4000 };
    await runHealthSync(user, { sync: async () => null, window: () => 3, mark });
    expect(mark).not.toHaveBeenCalled();
    await runHealthSync(user, { sync: async () => today as never, window: () => 30, mark });
    expect(mark).toHaveBeenCalledTimes(1);
    expect(healthLastToday()).toEqual(today);
  });
  it('is not due again straight after a sync, and is due once the clock is reset or time has passed', async () => {
    await runHealthSync(user, { sync: async () => null, window: () => 3, mark: () => {} });
    expect(healthSyncDue()).toBe(false);
    expect(healthSyncDue(healthLastSyncAt() + HEALTH_RESYNC_MS + 1)).toBe(true);
    resetHealthSyncClock();
    expect(healthSyncDue()).toBe(true);
  });
  it('a failed read does not move the clock, and the next call tries again', async () => {
    resetHealthSyncClock();
    await expect(runHealthSync(user, { sync: async () => { throw new Error('Health data timed out. Try again.'); }, window: () => 3, mark: () => {} })).rejects.toThrow('timed out');
    expect(healthSyncDue()).toBe(true);
    const sync = vi.fn(async () => null);
    await runHealthSync(user, { sync, window: () => 3, mark: () => {} });
    expect(sync).toHaveBeenCalledTimes(1);
  });
});
