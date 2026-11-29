import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../pushSend', () => ({ sendPushToUsers: vi.fn(async () => ({ sent: 0, failed: 0 })) }));

import { scoreWorkout, boardFacets, readBoard, boardPosition, rebuildUserBoards, readProfile, clearStrengthConfigCache } from './server';
import { earnedAchievements, weekKey } from './achievements';
import { DEFAULT_STRENGTH_CONFIG as C } from './engine';

/** A small in-memory stand-in for the parts of Firestore this module uses. */
function fakeDb() {
  const store = new Map<string, Record<string, unknown>>();
  const isPlain = (v: unknown) => !!v && typeof v === 'object' && (v as object).constructor === Object;
  const resolve = (v: unknown, old: unknown): unknown => {
    if (isPlain(v)) { const o: Record<string, unknown> = isPlain(old) ? { ...(old as object) } : {}; for (const [k, x] of Object.entries(v as object)) o[k] = resolve(x, o[k]); return o; }
    if (v && typeof v === 'object' && !Array.isArray(v) && 'operand' in (v as object)) return (Number(old) || 0) + Number((v as { operand: number }).operand);
    if (v && typeof v === 'object' && !Array.isArray(v) && !isPlain(v)) return Date.now(); // serverTimestamp
    return v;
  };
  const snap = (path: string) => ({ id: path.split('/').pop()!, exists: store.has(path), data: () => store.get(path), ref: doc(path) });
  function doc(path: string): any {
    return {
      id: path.split('/').pop()!, path,
      get: async () => snap(path),
      set: async (data: Record<string, unknown>, opts?: { merge?: boolean }) => { store.set(path, resolve(data, opts?.merge ? store.get(path) : undefined) as Record<string, unknown>); },
      update: async (data: Record<string, unknown>) => { store.set(path, { ...(store.get(path) ?? {}), ...(resolve(data, undefined) as object) }); },
      collection: (name: string) => collection(`${path}/${name}`),
    };
  }
  function collection(path: string) {
    const rows = () => [...store.keys()].filter((k) => k.startsWith(path + '/') && !k.slice(path.length + 1).includes('/')).map((k) => snap(k));
    const query = (filters: Array<(d: Record<string, unknown>) => boolean>, order?: string, lim?: number, after?: string) => ({
      where: (f: string, op: string, v: unknown) => query([...filters, (d) => (op === '==' ? d[f] === v : op === '>' ? (d[f] as number) > (v as number) : true)], order, lim, after),
      orderBy: (f: string) => query(filters, f, lim, after),
      limit: (n: number) => query(filters, order, n, after),
      startAfter: (s: { id: string }) => query(filters, order, lim, s.id),
      count: () => ({ get: async () => ({ data: () => ({ count: rows().filter((r) => filters.every((f) => f(r.data()!))).length }) }) }),
      get: async () => {
        let r = rows().filter((x) => filters.every((f) => f(x.data()!)));
        if (order) r = r.sort((a, b) => (b.data()![order] as number) - (a.data()![order] as number));
        if (after) r = r.slice(r.findIndex((x) => x.id === after) + 1);
        if (lim) r = r.slice(0, lim);
        return { docs: r, size: r.length };
      },
    });
    return { doc: (id: string) => doc(`${path}/${id}`), add: async (data: Record<string, unknown>) => { await doc(`${path}/auto${store.size}`).set(data); }, ...query([]) };
  }
  const db = {
    collection,
    batch: () => { const ops: Array<() => Promise<void>> = []; return { set: (r: ReturnType<typeof doc>, d: Record<string, unknown>, o?: { merge?: boolean }) => { ops.push(() => r.set(d, o)); }, delete: (r: ReturnType<typeof doc>) => { ops.push(async () => { store.delete(r.path); }); }, commit: async () => { for (const o of ops) await o(); } }; },
  };
  return { db: db as never, store };
}

const bench = (weight: number, reps: number) => [{ name: 'Barbell Bench Press', sets: [{ weight: weight * 0.4, reps: 10, completed: true }, { weight, reps, completed: true }] }];
let f: ReturnType<typeof fakeDb>;
beforeEach(() => { f = fakeDb(); clearStrengthConfigCache(); f.store.set('users/u1', { displayName: 'Alex', sex: 'male', currentWeightKg: 80, photoURL: null }); });

describe('scoreWorkout', () => {
  it('asks for the missing profile detail instead of inventing a rating', async () => {
    f.store.set('users/u2', { displayName: 'No Sex', currentWeightKg: 80 });
    const r = await scoreWorkout(f.db, 'u2', { eventId: 'evt_000001', exercises: bench(100, 5), unit: 'kg' });
    expect(r.results).toEqual([]); expect(r.needs).toEqual(['sex']);
    expect([...f.store.keys()].some((k) => k.startsWith('strengthSets/'))).toBe(false);
  });
  it('rates the working set, stores it with its version, and skips the warm-up', async () => {
    const r = await scoreWorkout(f.db, 'u1', { eventId: 'evt_000002', exercises: bench(100, 5), unit: 'kg' });
    expect(r.results).toHaveLength(1);
    expect(r.results[0]).toMatchObject({ exerciseId: 'bench', prevBest: null, isPr: false, rankUp: false, held: false });
    expect(r.results[0].score).toBeGreaterThan(600);
    const sets = [...f.store.entries()].filter(([k]) => k.startsWith('strengthSets/'));
    expect(sets).toHaveLength(1);
    expect(sets[0][1]).toMatchObject({ uid: 'u1', exerciseId: 'bench', weightKg: 100, reps: 5, bodyweightKg: 80, sex: 'male', version: C.version });
    expect(f.store.get('strengthRatings/u1_bench')).toMatchObject({ count: 1 });
    expect(r.newAchievements).toContain('first_blood');
  });
  it('is idempotent per workout', async () => {
    const a = await scoreWorkout(f.db, 'u1', { eventId: 'evt_000003', exercises: bench(100, 5), unit: 'kg' });
    const b = await scoreWorkout(f.db, 'u1', { eventId: 'evt_000003', exercises: bench(140, 5), unit: 'kg' });
    expect(b).toEqual(a);
    expect((f.store.get('strengthRatings/u1_bench') as { count: number }).count).toBe(1);
    await expect(scoreWorkout(f.db, 'someone-else', { eventId: 'evt_000003', exercises: [], unit: 'kg' })).rejects.toThrow('forbidden');
  });
  it('records a personal record and a rank-up, and notifies', async () => {
    await scoreWorkout(f.db, 'u1', { eventId: 'evt_000004', exercises: bench(60, 5), unit: 'kg' });
    const r = await scoreWorkout(f.db, 'u1', { eventId: 'evt_000005', exercises: bench(90, 5), unit: 'kg' });
    expect(r.results[0]).toMatchObject({ isPr: true, rankUp: true });
    expect(r.newAchievements).toEqual(expect.arrayContaining(['rank_up', 'iron_will']));
    expect([...f.store.entries()].some(([k, v]) => k.startsWith('notifications/') && v.title === 'NEW RANK UNLOCKED')).toBe(true);
    const lower = await scoreWorkout(f.db, 'u1', { eventId: 'evt_000006', exercises: bench(70, 5), unit: 'kg' });
    expect(lower.results[0]).toMatchObject({ isPr: false, rankUp: false });
    expect((f.store.get('strengthRatings/u1_bench') as { best: { weightKg: number } }).best.weightKg).toBe(90);
  });
  it('converts pounds', async () => {
    const kg = await scoreWorkout(f.db, 'u1', { eventId: 'evt_000007', exercises: bench(100, 5), unit: 'kg' });
    f.store.set('users/u3', { displayName: 'Lb', sex: 'male', currentWeightKg: 80 });
    const lb = await scoreWorkout(f.db, 'u3', { eventId: 'evt_000008', exercises: bench(220.46, 5), unit: 'lbs' });
    expect(lb.results[0].score).toBe(kg.results[0].score);
  });
  it('holds an implausible lift and does not let it become the rating', async () => {
    const r = await scoreWorkout(f.db, 'u1', { eventId: 'evt_000009', exercises: bench(400, 10), unit: 'kg' });
    expect(r.results[0].held).toBe(true);
    expect(f.store.has('strengthRatings/u1_bench')).toBe(false);
    expect([...f.store.values()].some((v) => v.kind === 'implausible')).toBe(true);
  });
  it('never rates a set marked warm-up, and stores reps in reserve', async () => {
    const exercises = [{ name: 'Bench Press', sets: [{ weight: 120, reps: 5, completed: true, warmup: true }, { weight: 100, reps: 5, completed: true, warmup: false, rir: 2 }] }];
    const r = await scoreWorkout(f.db, 'u1', { eventId: 'evt_warm01', exercises, unit: 'kg' });
    const sets = [...f.store.entries()].filter(([k]) => k.startsWith('strengthSets/')).map(([, v]) => v);
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatchObject({ weightKg: 100, reps: 5, rir: 2 });
    const plain = await scoreWorkout(f.db, 'u1', { eventId: 'evt_warm02', exercises: [{ name: 'Bench Press', sets: [{ weight: 100, reps: 7, completed: true, warmup: false }] }], unit: 'kg' });
    expect(r.results[0].score).toBe(plain.results[0].score);
  });
  it('feeds a joined challenge', async () => {
    const t = Date.now();
    f.store.set('strengthChallenges/c1', { title: 'Bench', type: 'highest', exerciseId: 'bench', startAt: t - 1000, endAt: t + 86400000, teamOf: null, createdBy: 'a' });
    f.store.set('strengthChallenges/c1/entries/u1', { uid: 'u1', name: 'Alex', photo: null, joinedAt: t - 500, baseline: {}, best: {}, rankUps: 0, value: 0, review: false, updatedAt: 0 });
    f.store.set('strengthProfiles/u1', { challenges: ['c1'] });
    const r = await scoreWorkout(f.db, 'u1', { eventId: 'evt_chal01', exercises: bench(100, 5), unit: 'kg' });
    expect((f.store.get('strengthChallenges/c1/entries/u1') as { value: number }).value).toBe(r.results[0].score);
  });
  it('ignores unranked lifts', async () => {
    const r = await scoreWorkout(f.db, 'u1', { eventId: 'evt_000010', exercises: [{ name: 'Leg Press', sets: [{ weight: 300, reps: 10, completed: true }] }], unit: 'kg' });
    expect(r.results).toEqual([]); expect(r.needs).toEqual([]);
  });
  it('gives an overall index only after three main lifts', async () => {
    const one = await scoreWorkout(f.db, 'u1', { eventId: 'evt_000011', exercises: bench(100, 5), unit: 'kg' });
    expect(one.overall).toBeNull();
    const three = await scoreWorkout(f.db, 'u1', { eventId: 'evt_000012', exercises: [{ name: 'Squat', sets: [{ weight: 140, reps: 5, completed: true }] }, { name: 'Deadlift', sets: [{ weight: 180, reps: 3, completed: true }] }], unit: 'kg' });
    expect(three.overall).toBeGreaterThan(400);
  });
});

describe('leaderboards', () => {
  it('lists a member only after they join, and removes them when they leave', async () => {
    await scoreWorkout(f.db, 'u1', { eventId: 'evt_000013', exercises: bench(100, 5), unit: 'kg' });
    expect((await readBoard(f.db, 'bench', 'all', 25)).rows).toEqual([]);
    const p = await readProfile(f.db, 'u1');
    await rebuildUserBoards(f.db, { ...p, public: true, country: 'GB' });
    for (const facet of ['all', 's:male', 'c:GB', 'b:80-90', 's:male|c:GB|b:80-90']) expect((await readBoard(f.db, 'bench', facet, 25)).rows.map((r) => r.uid)).toEqual(['u1']);
    expect(await boardPosition(f.db, 'bench', 'all', 'u1')).toEqual({ position: 1, total: 1 });
    await rebuildUserBoards(f.db, { ...p, public: false, country: 'GB' });
    expect((await readBoard(f.db, 'bench', 'all', 25)).rows).toEqual([]);
  });
  it('orders by rating and pages', async () => {
    for (let i = 0; i < 30; i++) {
      f.store.set(`users/m${i}`, { displayName: `M${i}`, sex: 'male', currentWeightKg: 80 });
      f.store.set(`strengthProfiles/m${i}`, { public: true });
      await scoreWorkout(f.db, `m${i}`, { eventId: `evt_m${String(i).padStart(4, '0')}`, exercises: bench(60 + i * 2, 5), unit: 'kg' });
    }
    const first = await readBoard(f.db, 'bench', 'all', 25);
    expect(first.rows).toHaveLength(25); expect(first.rows[0].uid).toBe('m29'); expect(first.rows[0].position).toBe(1);
    expect(first.rows.map((r) => r.score)).toEqual([...first.rows.map((r) => r.score)].sort((a, b) => b - a));
    const second = await readBoard(f.db, 'bench', 'all', 25, first.next!);
    expect(second.rows).toHaveLength(5); expect(second.rows[0].position).toBe(26); expect(second.next).toBeNull();
    expect(await boardPosition(f.db, 'bench', 'all', 'm0')).toEqual({ position: 30, total: 30 });
  });
  it('builds every filter combination', () => {
    expect(boardFacets({ sex: 'male', country: 'GB', band: '80-90' })).toHaveLength(8);
    expect(boardFacets({ sex: 'male', country: null, band: null })).toEqual(['all', 's:male']);
    expect(boardFacets({ sex: null, country: null, band: null })).toEqual(['all']);
  });
});

describe('achievements', () => {
  const base = { bests: {}, rankUps: 0, prs: 0, weeks: [], sets: 0 };
  it('separates strength from consistency', () => {
    expect(earnedAchievements({ ...base, sets: 5, weeks: ['2026-W40', '2026-W41', '2026-W42', '2026-W43'] }, C)).toEqual(['first_blood', 'consistency']);
    expect(earnedAchievements({ ...base, sets: 1, bests: { bench: 450, squat: 420, deadlift: 480 } }, C)).toEqual(expect.arrayContaining(['first_rank', 'triple_threat']));
    expect(earnedAchievements({ ...base, sets: 1, bests: { bench: 450, squat: 420, deadlift: 380 } }, C)).not.toContain('triple_threat');
    expect(earnedAchievements({ ...base, sets: 1, bests: { bench: 910, squat: 720, deadlift: 705 } }, C)).toEqual(expect.arrayContaining(['elite_status', 'apex_predator']));
  });
  it('keys weeks', () => { expect(weekKey(new Date('2026-11-29T12:00:00Z'))).toBe('2026-W48'); expect(weekKey(new Date('2026-01-01T12:00:00Z'))).toBe('2026-W01'); });
});
