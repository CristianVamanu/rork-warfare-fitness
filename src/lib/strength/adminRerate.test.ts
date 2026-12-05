import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../pushSend', () => ({ sendPushToUsers: vi.fn(async () => ({ sent: 0, failed: 0 })) }));

import { ratingsOverview, previewRerate, rerateChunk, stepRerate, readRerateState } from './adminRerate';
import { scoreWorkout, clearStrengthConfigCache } from './server';
import { DEFAULT_STRENGTH_CONFIG as C, scoreSet, type StrengthConfig } from './engine';

/** In-memory Firestore: enough for the strength module plus id-ordered paging. */
function fakeDb() {
  const store = new Map<string, Record<string, unknown>>();
  const isPlain = (v: unknown) => !!v && typeof v === 'object' && (v as object).constructor === Object;
  const resolve = (v: unknown, old: unknown): unknown => {
    if (isPlain(v)) { const o: Record<string, unknown> = isPlain(old) ? { ...(old as object) } : {}; for (const [k, x] of Object.entries(v as object)) o[k] = resolve(x, o[k]); return o; }
    if (v && typeof v === 'object' && !Array.isArray(v) && 'operand' in (v as object)) return (Number(old) || 0) + Number((v as { operand: number }).operand);
    if (v && typeof v === 'object' && !Array.isArray(v) && !isPlain(v)) return Date.now();
    return v;
  };
  const snap = (path: string) => ({ id: path.split('/').pop()!, exists: store.has(path), data: () => store.get(path), ref: doc(path) });
  function doc(path: string): any {
    return {
      id: path.split('/').pop()!, path,
      get: async () => snap(path),
      set: async (data: Record<string, unknown>, opts?: { merge?: boolean }) => { store.set(path, resolve(data, opts?.merge ? store.get(path) : undefined) as Record<string, unknown>); },
      update: async (data: Record<string, unknown>) => { store.set(path, { ...(store.get(path) ?? {}), ...(resolve(data, undefined) as object) }); },
      delete: async () => { store.delete(path); },
      collection: (name: string) => collection(`${path}/${name}`),
    };
  }
  function collection(path: string): any {
    const rows = () => [...store.keys()].filter((k) => k.startsWith(path + '/') && !k.slice(path.length + 1).includes('/')).sort().map(snap);
    const query = (filters: Array<(d: Record<string, unknown>) => boolean>, lim?: number, after?: string): any => ({
      where: (f: string, _op: string, v: unknown) => query([...filters, (d) => d[f] === v], lim, after),
      orderBy: () => query(filters, lim, after), // only ever by document id here
      limit: (n: number) => query(filters, n, after),
      startAfter: (s: string | { id: string }) => query(filters, lim, typeof s === 'string' ? s : s.id),
      count: () => ({ get: async () => ({ data: () => ({ count: rows().filter((r) => filters.every((f) => f(r.data()!))).length }) }) }),
      get: async () => {
        let r = rows().filter((x) => filters.every((f) => f(x.data()!)));
        if (after) r = r.filter((x) => x.id > after);
        if (lim) r = r.slice(0, lim);
        return { docs: r, size: r.length, empty: !r.length };
      },
    });
    return { doc: (id: string) => doc(`${path}/${id}`), add: async (data: Record<string, unknown>) => { await doc(`${path}/auto${store.size}`).set(data); }, ...query([]) };
  }
  const db = {
    collection,
    batch: () => { const ops: Array<() => Promise<void>> = []; return { set: (r: any, d: Record<string, unknown>, o?: { merge?: boolean }) => { ops.push(() => r.set(d, o)); }, delete: (r: any) => { ops.push(async () => { store.delete(r.path); }); }, commit: async () => { for (const o of ops) await o(); } }; },
  };
  return { db: db as never, store };
}

const bench = (weight: number) => [{ name: 'Barbell Bench Press', sets: [{ weight, reps: 5, completed: true }] }];
/** A stricter bench standard for men: every male bench score drops. */
const harder = (): StrengthConfig => { const c = structuredClone(C) as StrengthConfig; c.version = C.version + 1; c.exercises.bench.anchors.male = { a200: 0.9, a900: 2.6 }; return c; };

let f: ReturnType<typeof fakeDb>;
const USERS = ['a1', 'a2', 'a3', 'a4', 'a5'];
const KG = [80, 90, 100, 110, 50]; // the last member is a woman
beforeEach(async () => {
  f = fakeDb(); clearStrengthConfigCache();
  for (const [i, u] of USERS.entries()) {
    f.store.set(`users/${u}`, { displayName: `M${i}`, sex: i === 4 ? 'female' : 'male', currentWeightKg: 80, photoURL: null });
    await scoreWorkout(f.db, u, { eventId: `evt_00000${i}`, exercises: bench(KG[i]), unit: 'kg' });
  }
  f.store.set('strengthProfiles/a1', { ...(f.store.get('strengthProfiles/a1') ?? {}), public: true });
});

describe('ratingsOverview', () => {
  it('counts every rating, past the old 3,000 ceiling', async () => {
    for (let i = 0; i < 3500; i++) f.store.set(`strengthRatings/z${String(i).padStart(5, '0')}_bench`, { uid: `z${i}`, exerciseId: 'bench', best: { score: 300 + (i % 400) } });
    const o = await ratingsOverview(f.db, C);
    expect(o.ratings).toBe(3505);
    expect(o.distribution.reduce((a, b) => a + b, 0)).toBe(3505);
    expect(o.perLift.bench.lifters).toBe(3505);
  });
});

describe('previewRerate', () => {
  it('reports who would move, writes nothing, and uses each member\'s own sex', async () => {
    const before = JSON.stringify([...f.store.entries()]);
    const p = await previewRerate(f.db, harder());
    expect(p.ratings).toBe(5);
    expect(p.changed).toBe(4); // the four men; the woman's standard did not change
    expect(p.truncated).toBe(false);
    expect(JSON.stringify([...f.store.entries()])).toBe(before);
  });
});

describe('rerateChunk', () => {
  it('re-rates every member across several calls and stops with a null cursor', async () => {
    const cfg = harder();
    const old = Object.fromEntries(USERS.map((u) => [u, (f.store.get(`strengthRatings/${u}_bench`) as any).best.score]));
    let cursor: string | null = null, calls = 0, changed = 0;
    do { const c = await rerateChunk(f.db, cfg, cursor, { pageSize: 2, budgetMs: -1 }); cursor = c.cursor; changed += c.changed; calls++; } while (cursor && calls < 20);
    expect(cursor).toBeNull();
    expect(calls).toBeGreaterThan(1);
    expect(changed).toBe(4);
    for (const [i, u] of USERS.entries()) {
      const best = (f.store.get(`strengthRatings/${u}_bench`) as any).best;
      const want = scoreSet(cfg.exercises.bench, i === 4 ? 'female' : 'male', 80, { weightKg: KG[i], reps: 5 }, cfg);
      expect(want.ok && best.score).toBe(want.ok && want.score);
      if (i < 4) { expect(best.version).toBe(cfg.version); expect(best.previous.score).toBe(old[u]); expect(best.score).toBeLessThan(old[u]); }
      else expect(best.score).toBe(old[u]);
      expect((f.store.get(`strengthProfiles/${u}`) as any).bests.bench).toBe(best.score);
    }
    // the public member's board row carries the new score
    const row = [...f.store.entries()].find(([k]) => k.startsWith('strengthBoards/bench__') && k.endsWith('/entries/a1'));
    expect(row && (row[1] as any).score).toBe((f.store.get('strengthRatings/a1_bench') as any).best.score);
  });
  it('changes nothing when run again', async () => {
    const cfg = harder();
    await rerateChunk(f.db, cfg, null);
    const again = await rerateChunk(f.db, cfg, null);
    expect(again).toMatchObject({ cursor: null, users: 5, ratings: 5, changed: 0 });
  });
});

describe('stepRerate', () => {
  it('stores progress, resumes from it, and marks the run done', async () => {
    const cfg = harder();
    const first = await stepRerate(f.db, cfg, true, -1);
    expect(first.done).toBe(false); expect(first.users).toBe(1);
    expect(await readRerateState(f.db)).toMatchObject({ version: cfg.version, cursor: 'a1', done: false });
    let s = first, guard = 0;
    while (!s.done && guard++ < 20) s = await stepRerate(f.db, cfg, false, -1);
    expect(s).toMatchObject({ done: true, cursor: null, users: 5, changed: 4 });
    expect((await stepRerate(f.db, cfg, false, -1)).users).toBe(5); // already done: no second pass
  });
  it('starts over for a new version instead of continuing an old run', async () => {
    const cfg = harder();
    await stepRerate(f.db, cfg, true, -1);
    const next = { ...cfg, version: cfg.version + 1 };
    const s = await stepRerate(f.db, next, false, -1);
    expect(s.version).toBe(next.version); expect(s.users).toBe(1); expect(s.cursor).toBe('a1');
  });
});
