import { describe, it, expect, beforeEach } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';
import { readMemberProgramDocs, resetProgramListRead } from './programListRead';
import { isCoachingProgram, memberHasCoachingProgram } from './coachingPrograms';

type Row = Record<string, unknown>;
/** A minimal in-memory `programs` collection that counts every document it hands back. */
function fakeDb(rows: Record<string, Row>) {
  const stats = { docsRead: 0, fullReads: 0 };
  const snap = (ids: string[]) => { stats.docsRead += ids.length; return { docs: ids.map((id) => ({ id, exists: true, data: () => rows[id] })) }; };
  const match = (f: string, op: string, v: unknown) => Object.keys(rows).sort().filter((id) => (op === '==' ? rows[id][f] === v : (v as unknown[]).includes(rows[id][f])));
  const col = {
    get: async () => { stats.fullReads++; return snap(Object.keys(rows).sort()); },
    count: () => ({ get: async () => ({ data: () => ({ count: Object.keys(rows).length }) }) }),
    where: (f: string, op: string, v: unknown) => ({
      get: async () => snap(match(f, op, v)),
      count: () => ({ get: async () => ({ data: () => ({ count: match(f, op, v).length }) }) }),
    }),
    doc: (id: string) => ({ id }),
  };
  const db = {
    collection: () => col,
    getAll: async (...refs: { id: string }[]) => { stats.docsRead += refs.length; return refs.map((r) => ({ id: r.id, exists: r.id in rows, data: () => rows[r.id] })); },
  } as unknown as Firestore;
  return { db, stats, rows };
}

/** The rule the list has always applied, on the whole collection: the reference answer. */
const reference = (rows: Record<string, Row>, uid: string, me: Row) =>
  Object.keys(rows).sort().filter((id) => (!isCoachingProgram(rows[id]) || memberHasCoachingProgram(me, id)) && !(rows[id].visibility === 'personal' && rows[id].ownerId !== uid));
const visibleIds = (docs: { id: string; data: () => Row }[], uid: string, me: Row) =>
  docs.filter((d) => (!isCoachingProgram(d.data()) || memberHasCoachingProgram(me, d.id)) && !(d.data().visibility === 'personal' && d.data().ownerId !== uid)).map((d) => d.id);

const library: Record<string, Row> = {
  a_public: { name: 'Alpha', visibility: 'public', isPublic: true },
  b_draft: { name: 'Draft', visibility: 'public', isPublic: false },
  c_coaching: { name: '1-to-1', visibility: 'coaching', isPublic: false },
  d_oldPublic: { name: 'Old public', isPublic: true },
};
const others = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`p_other${String(i).padStart(4, '0')}`, { name: `Theirs ${i}`, visibility: 'personal', ownerId: `u${i}`, isPublic: false }]));
const mine = { m_mine1: { name: 'Mine 1', visibility: 'personal', ownerId: 'me', isPublic: false }, m_mine2: { name: 'Mine 2', visibility: 'personal', ownerId: 'me', isPublic: false } };
const me = { activeProgram: { programId: 'a_public' } };

beforeEach(() => resetProgramListRead());

describe('readMemberProgramDocs', () => {
  it('gives the same programs as reading the whole collection, without reading other members\' workouts', async () => {
    const { db, stats, rows } = fakeDb({ ...library, ...others(2000), ...mine });
    const r = await readMemberProgramDocs(db, 'me');
    expect(r.mode).toBe('lean');
    expect(visibleIds(r.docs, 'me', me)).toEqual(reference(rows, 'me', me));
    expect(stats.fullReads).toBe(0);
    expect(stats.docsRead).toBeLessThan(15); // 2,006 documents in the collection
    expect(r.docs.some((d) => d.id.startsWith('p_other'))).toBe(false);
  });

  it('a library document with no visibility and no isPublic: full read once, then lean and still complete', async () => {
    const { db, stats, rows } = fakeDb({ ...library, e_legacy: { name: 'Legacy, no fields' }, f_legacyDraft: { name: 'Legacy draft', isPublic: false }, ...others(500), ...mine });
    const first = await readMemberProgramDocs(db, 'me');
    expect(first.mode).toBe('full');
    expect(visibleIds(first.docs, 'me', me)).toEqual(reference(rows, 'me', me));
    const before = stats.docsRead;
    const second = await readMemberProgramDocs(db, 'me');
    expect(second.mode).toBe('lean');
    expect(visibleIds(second.docs, 'me', me)).toEqual(reference(rows, 'me', me));
    expect(visibleIds(second.docs, 'me', me)).toContain('e_legacy');
    expect(visibleIds(second.docs, 'me', me)).toContain('f_legacyDraft');
    expect(stats.docsRead - before).toBeLessThan(15);
  });

  it('a new library document the field queries miss is never left out: the count catches it', async () => {
    const { db, rows } = fakeDb({ ...library, ...others(50), ...mine });
    expect((await readMemberProgramDocs(db, 'me')).mode).toBe('lean');
    rows.g_new = { name: 'Added later, no fields' };
    const r = await readMemberProgramDocs(db, 'me');
    expect(r.mode).toBe('full');
    expect(visibleIds(r.docs, 'me', me)).toContain('g_new');
    expect(visibleIds((await readMemberProgramDocs(db, 'me')).docs, 'me', me)).toEqual(reference(rows, 'me', me));
  });

  it('a deleted library document drops out, and an edit shows on the next read', async () => {
    const { db, rows } = fakeDb({ ...library, e_legacy: { name: 'Legacy' }, ...others(20), ...mine });
    await readMemberProgramDocs(db, 'me'); // learns e_legacy
    delete rows.e_legacy; rows.a_public = { ...rows.a_public, name: 'Alpha renamed' };
    const r = await readMemberProgramDocs(db, 'me');
    expect(visibleIds(r.docs, 'me', me)).toEqual(reference(rows, 'me', me));
    expect(r.docs.find((d) => d.id === 'a_public')!.data().name).toBe('Alpha renamed');
  });

  it('coaching programs still reach only the member put on them', async () => {
    const { db, rows } = fakeDb({ ...library, ...others(10), ...mine });
    const r = await readMemberProgramDocs(db, 'me');
    expect(visibleIds(r.docs, 'me', me)).not.toContain('c_coaching');
    const onIt = { activeProgram: { programId: 'c_coaching' } };
    expect(visibleIds(r.docs, 'me', onIt)).toEqual(reference(rows, 'me', onIt));
    expect(visibleIds(r.docs, 'me', onIt)).toContain('c_coaching');
  });

  it('a member with no saved workouts, and an empty collection', async () => {
    const a = fakeDb({ ...library, ...others(30) });
    expect(visibleIds((await readMemberProgramDocs(a.db, 'me')).docs, 'me', me)).toEqual(reference(a.rows, 'me', me));
    const b = fakeDb({});
    expect((await readMemberProgramDocs(b.db, 'me')).docs).toEqual([]);
  });

  it('returns documents in id order, as the whole-collection read did', async () => {
    const { db } = fakeDb({ ...library, ...others(5), ...mine });
    const ids = (await readMemberProgramDocs(db, 'me')).docs.map((d) => d.id);
    expect(ids).toEqual([...ids].sort());
  });
});
