import { describe, it, expect } from 'vitest';
import { staleCache } from './staleCache';

const setup = (results: Array<unknown>) => {
  let t = 0, calls = 0;
  const load = async () => { const r = results[Math.min(calls, results.length - 1)]; calls++; if (r instanceof Error) throw r; return r; };
  const get = staleCache(load, { ttlMs: 60_000, errorTtlMs: 15_000, now: () => t });
  return { get, calls: () => calls, tick: (ms: number) => { t += ms; } };
};

describe('staleCache', () => {
  it('keeps a good value for the ttl, then reads again', async () => {
    const c = setup([{ n: 1 }, { n: 2 }]);
    expect(await c.get()).toEqual({ n: 1 }); c.tick(59_000);
    expect(await c.get()).toEqual({ n: 1 }); expect(c.calls()).toBe(1);
    c.tick(2_000); expect(await c.get()).toEqual({ n: 2 }); expect(c.calls()).toBe(2);
  });
  it('shares one read between callers in flight', async () => {
    const c = setup([{ n: 1 }]);
    const [a, b, d] = await Promise.all([c.get(), c.get(), c.get()]);
    expect([a, b, d]).toEqual([{ n: 1 }, { n: 1 }, { n: 1 }]); expect(c.calls()).toBe(1);
  });
  it('does not ask again on every call while the source is failing', async () => {
    const c = setup([new Error('down')]);
    for (let i = 0; i < 50; i++) { expect(await c.get()).toBeNull(); c.tick(100); }
    expect(c.calls()).toBe(1);
    c.tick(15_000); await c.get(); expect(c.calls()).toBe(2);
  });
  it('answers with the last good value during a failure, and recovers', async () => {
    const c = setup([{ n: 1 }, new Error('down'), new Error('down'), { n: 3 }]);
    expect(await c.get()).toEqual({ n: 1 }); c.tick(61_000);
    expect(await c.get()).toEqual({ n: 1 }); expect(c.calls()).toBe(2);
    c.tick(5_000); expect(await c.get()).toEqual({ n: 1 }); expect(c.calls()).toBe(2);
    c.tick(11_000); expect(await c.get()).toEqual({ n: 1 }); expect(c.calls()).toBe(3);
    c.tick(16_000); expect(await c.get()).toEqual({ n: 3 }); expect(c.calls()).toBe(4);
  });
  it('caches a legitimately empty value like any other', async () => {
    const c = setup([null]);
    expect(await c.get()).toBeNull(); c.tick(30_000); expect(await c.get()).toBeNull(); expect(c.calls()).toBe(1);
  });
  it('with staleForMs, hands out the old value at once and refreshes behind it', async () => {
    let t = 0, calls = 0; let release: (v: unknown) => void = () => {};
    const get = staleCache(() => { calls++; return calls === 1 ? Promise.resolve('old') : new Promise((r) => { release = r; }); }, { ttlMs: 60_000, errorTtlMs: 5_000, staleForMs: 3_600_000, now: () => t });
    expect(await get()).toBe('old');
    t = 70_000; expect(await get()).toBe('old'); expect(await get()).toBe('old'); expect(calls).toBe(2);
    release('new'); await new Promise((r) => setTimeout(r)); expect(await get()).toBe('new'); expect(calls).toBe(2);
  });
  it('with staleForMs, a value older than the limit is waited for, not shown', async () => {
    let t = 0, calls = 0;
    const get = staleCache(async () => ++calls, { ttlMs: 60_000, errorTtlMs: 5_000, staleForMs: 600_000, now: () => t });
    expect(await get()).toBe(1); t = 700_000; expect(await get()).toBe(2);
  });
});
