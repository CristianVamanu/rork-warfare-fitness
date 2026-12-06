import { describe, it, expect } from 'vitest';
import { narrowPlan, sumPayload, serialByKey } from './statsNarrow';

const TODAY = '2026-12-06', YESTERDAY = '2026-12-05';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('which part of the cache an event re-derives', () => {
  const derivedToday = { fullDate: TODAY };
  it('a meal: today\'s calories only; water: today\'s water only; a weigh-in or measurement: nothing', () => {
    expect(narrowPlan('MEAL_LOGGED', derivedToday, TODAY)).toEqual({ kind: 'sum', eventType: 'MEAL_LOGGED', payloadField: 'calories', cacheField: 'caloriesToday' });
    expect(narrowPlan('WATER_LOGGED', derivedToday, TODAY)).toEqual({ kind: 'sum', eventType: 'WATER_LOGGED', payloadField: 'amountMl', cacheField: 'waterToday' });
    expect(narrowPlan('WEIGHT_RECORDED', derivedToday, TODAY)).toEqual({ kind: 'skip' });
    expect(narrowPlan('MEASUREMENTS_RECORDED', derivedToday, TODAY)).toEqual({ kind: 'skip' });
  });
  it('a workout is always derived in full (count and streak)', () => {
    expect(narrowPlan('WORKOUT_COMPLETED', derivedToday, TODAY)).toEqual({ kind: 'full' });
  });
  it('everything is derived in full when there is any doubt', () => {
    expect(narrowPlan('MEAL_LOGGED', { fullDate: YESTERDAY }, TODAY).kind).toBe('full'); // first event of a new day
    expect(narrowPlan('MEAL_LOGGED', {}, TODAY).kind).toBe('full');                       // cache from before this change
    expect(narrowPlan('MEAL_LOGGED', { cacheDate: TODAY } as never, TODAY).kind).toBe('full'); // cacheDate alone is not proof
    expect(narrowPlan('MEAL_LOGGED', null, TODAY).kind).toBe('full');                     // no local profile
    expect(narrowPlan(undefined, derivedToday, TODAY).kind).toBe('full');                 // called without an event (migration)
    expect(narrowPlan('SOMETHING_NEW', derivedToday, TODAY).kind).toBe('full');           // an event type added later
  });
  it('sums exactly as the full derivation does', () => {
    expect(sumPayload([{ calories: 400 }, { calories: '250' }, { calories: undefined }, undefined, { other: 9 }], 'calories')).toBe(650);
    expect(sumPayload([], 'amountMl')).toBe(0);
  });
});

/**
 * A model of the real thing: stored events are the truth; the cache is derived
 * from them by the same plan and the same sum the app uses.
 */
function world(opts: { queued: boolean }) {
  const events = new Map<string, { type: string; day: string; payload: Record<string, unknown> }>();
  const cache: { totalWorkouts?: number; caloriesToday?: number; waterToday?: number; fullDate?: string } = {};
  const stats = { full: 0, narrow: 0, skipped: 0, queries: 0, writes: 0 };
  let day = TODAY;
  const todays = (type: string) => [...events.values()].filter((e) => e.type === type && e.day === day);
  const truth = () => ({ totalWorkouts: [...events.values()].filter((e) => e.type === 'WORKOUT_COMPLETED').length, caloriesToday: sumPayload(todays('MEAL_LOGGED').map((e) => e.payload), 'calories'), waterToday: sumPayload(todays('WATER_LOGGED').map((e) => e.payload), 'amountMl') });
  const deriveNow = async (trigger?: string) => {
    const plan = narrowPlan(trigger, cache, day);
    if (plan.kind === 'skip') { stats.skipped++; return; }
    if (plan.kind === 'sum') {
      stats.narrow++; stats.queries++;
      const read = sumPayload(todays(plan.eventType).map((e) => e.payload), plan.payloadField); // the read...
      await sleep(Math.random() * 4);                                                           // ...then network time...
      cache[plan.cacheField] = read; stats.writes++;                                            // ...then the write
      return;
    }
    stats.full++; stats.queries += 4;
    const t = truth(); await sleep(Math.random() * 4);
    Object.assign(cache, t, { fullDate: day }); stats.writes++;
  };
  const inOrder = serialByKey();
  const derive = (trigger?: string) => (opts.queued ? inOrder('u', trigger === 'MEAL_LOGGED' || trigger === 'WATER_LOGGED' ? trigger : trigger === 'WEIGHT_RECORDED' ? 'none' : 'full', () => deriveNow(trigger)) : deriveNow(trigger));
  return {
    cache, stats, truth, events,
    /** createEvent: a fixed id overwrites (a retry or duplicate upload), then the derivation is requested. */
    log: (id: string, type: string, payload: Record<string, unknown> = {}) => { events.set(id, { type, day, payload }); return derive(type); },
    remove: (id: string) => { events.delete(id); }, // deletes do not re-derive, today as before
    nextDay: () => { day = '2026-12-07'; },
  };
}

describe('the cache always equals what the stored events say', () => {
  it('meals and water logged, duplicated and retried: no double counting', async () => {
    const w = world({ queued: true });
    await w.log('w0', 'WORKOUT_COMPLETED');                       // first event today: full
    await w.log('m1', 'MEAL_LOGGED', { calories: 500 });
    await w.log('m1', 'MEAL_LOGGED', { calories: 500 });          // the same meal sent twice (retry): same id
    await w.log('m2', 'MEAL_LOGGED', { calories: 300 });
    await w.log('a1', 'WATER_LOGGED', { amountMl: 250 });
    await w.log('a1', 'WATER_LOGGED', { amountMl: 250 });
    await w.log('w0', 'WORKOUT_COMPLETED');                       // the same workout uploaded twice (offline outbox)
    expect(w.cache).toMatchObject(w.truth());
    expect(w.cache).toMatchObject({ totalWorkouts: 1, caloriesToday: 800, waterToday: 250 });
  });

  it('a deleted meal is gone from the total at the next meal (deleting alone has never refreshed the cache)', async () => {
    const w = world({ queued: true });
    await w.log('w0', 'WORKOUT_COMPLETED');
    await w.log('m1', 'MEAL_LOGGED', { calories: 500 });
    await w.log('m2', 'MEAL_LOGGED', { calories: 300 });
    w.remove('m1');
    expect(w.cache.caloriesToday).toBe(800);                      // unchanged by the delete, as before this change
    await w.log('m3', 'MEAL_LOGGED', { calories: 100 });
    expect(w.cache.caloriesToday).toBe(400);                      // derived from what is stored, not 800 - 500 + 100 by arithmetic
    expect(w.cache).toMatchObject(w.truth());
  });

  it('a new day starts with a full derivation, so yesterday\'s totals never carry over', async () => {
    const w = world({ queued: true });
    await w.log('w0', 'WORKOUT_COMPLETED'); await w.log('m1', 'MEAL_LOGGED', { calories: 900 }); await w.log('a1', 'WATER_LOGGED', { amountMl: 750 });
    w.nextDay();
    const fullBefore = w.stats.full;
    await w.log('a2', 'WATER_LOGGED', { amountMl: 250 });         // first event of the new day
    expect(w.stats.full).toBe(fullBefore + 1);
    expect(w.cache).toMatchObject({ caloriesToday: 0, waterToday: 250, totalWorkouts: 1, fullDate: '2026-12-07' });
  });

  it('twenty entries logged at the same moment: the cache ends equal to the events, every time', async () => {
    for (let round = 0; round < 25; round++) {
      const w = world({ queued: true });
      await w.log('w0', 'WORKOUT_COMPLETED');
      await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? w.log(`m${i}`, 'MEAL_LOGGED', { calories: 100 + i }) : w.log(`a${i}`, 'WATER_LOGGED', { amountMl: 250 }))));
      expect(w.cache).toMatchObject(w.truth());
    }
  });

  it('without the in-order queue the same burst can leave a stale total (the race the queue removes)', async () => {
    let stale = 0;
    for (let round = 0; round < 40; round++) {
      const w = world({ queued: false });
      await w.log('w0', 'WORKOUT_COMPLETED');
      await Promise.all(Array.from({ length: 12 }, (_, i) => w.log(`m${i}`, 'MEAL_LOGGED', { calories: 100 })));
      if (w.cache.caloriesToday !== w.truth().caloriesToday) stale++;
    }
    expect(stale).toBeGreaterThan(0);
  });

  it('what each event costs: full derivation once, then one query per meal or water entry, none for a weigh-in', async () => {
    const w = world({ queued: true });
    await w.log('m0', 'MEAL_LOGGED', { calories: 1 });            // first event today: full (4 queries)
    const after = { ...w.stats };
    await w.log('m1', 'MEAL_LOGGED', { calories: 1 }); await w.log('a1', 'WATER_LOGGED', { amountMl: 1 }); await w.log('k1', 'WEIGHT_RECORDED');
    expect(w.stats.full).toBe(after.full);
    expect(w.stats.queries - after.queries).toBe(2);
    expect(w.stats.writes - after.writes).toBe(2);
    expect(w.stats.skipped).toBe(1);
  });
});

describe('one derivation at a time per member', () => {
  it('runs in the order asked, never two at once, and separately per member', async () => {
    const run = serialByKey(); const log: string[] = []; let active = 0, peak = 0;
    const job = (name: string) => async () => { active++; peak = Math.max(peak, active); log.push(`start ${name}`); await sleep(3); log.push(`end ${name}`); active--; return name; };
    const r = await Promise.all([run('u', 'full', job('a')), run('u', 'MEAL_LOGGED', job('b')), run('u', 'WATER_LOGGED', job('c'))]);
    expect(r).toEqual(['a', 'b', 'c']);
    expect(log).toEqual(['start a', 'end a', 'start b', 'end b', 'start c', 'end c']);
    expect(peak).toBe(1);
    let both = 0, max = 0; const j2 = async () => { both++; max = Math.max(max, both); await sleep(3); both--; };
    await Promise.all([run('u1', 'full', j2), run('u2', 'full', j2)]);
    expect(max).toBe(2);
  });
  it('a request identical to one already waiting joins it; one that arrives after it started runs again', async () => {
    const run = serialByKey(); let runs = 0; const job = async () => { runs++; await sleep(3); };
    const first = run('u', 'full', job);                // starts at once
    await sleep(1);
    const a = run('u', 'MEAL_LOGGED', job), b = run('u', 'MEAL_LOGGED', job), c = run('u', 'MEAL_LOGGED', job);
    expect(a).toBe(b); expect(b).toBe(c);
    await Promise.all([first, a]);
    expect(runs).toBe(2);
    await run('u', 'MEAL_LOGGED', job);
    expect(runs).toBe(3);
  });
  it('a failed derivation does not block the next one', async () => {
    const run = serialByKey();
    await expect(run('u', 'full', async () => { throw new Error('offline'); })).rejects.toThrow('offline');
    await expect(run('u', 'full', async () => 'ok')).resolves.toBe('ok');
  });
});
