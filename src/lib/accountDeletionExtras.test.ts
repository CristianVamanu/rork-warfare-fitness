import { describe, it, expect, beforeEach } from 'vitest';
import { deleteExtraUserData, exportExtraUserData } from './accountDeletionExtras';

/** In-memory stand-in for the Firestore calls this module makes. */
function fakeDb() {
  const store = new Map<string, Record<string, unknown>>();
  const snap = (path: string) => ({ id: path.split('/').pop()!, exists: store.has(path), data: () => store.get(path), ref: doc(path) });
  function doc(path: string): any {
    return {
      id: path.split('/').pop()!, path,
      get: async () => snap(path),
      delete: async () => { store.delete(path); },
      update: async (d: Record<string, unknown>) => { store.set(path, { ...(store.get(path) ?? {}), ...d }); },
      collection: (name: string) => collection(`${path}/${name}`),
    };
  }
  function collection(path: string): any {
    const rows = () => [...store.keys()].filter((k) => k.startsWith(path + '/') && !k.slice(path.length + 1).includes('/')).map(snap);
    const q = (filters: Array<(d: Record<string, unknown>) => boolean>): any => ({
      where: (f: string, _op: string, v: unknown) => q([...filters, (d) => d[f] === v]),
      get: async () => { const docs = rows().filter((r) => filters.every((f) => f(r.data()!))); return { docs, size: docs.length, empty: !docs.length }; },
    });
    return { doc: (id: string) => doc(`${path}/${id}`), ...q([]) };
  }
  return { db: { collection } as never, store };
}

let f: ReturnType<typeof fakeDb>;
const has = (k: string) => f.store.has(k);
beforeEach(() => {
  f = fakeDb();
  const s = (k: string, v: Record<string, unknown> = {}) => f.store.set(k, v);
  // the member being deleted
  s('strengthProfiles/u1', { uid: 'u1', challenges: ['sc1'], sex: 'male' });
  s('strengthRatings/u1_bench', { uid: 'u1', exerciseId: 'bench', facets: ['all', 'male', 'c_GB'] });
  s('strengthRatings/u1_overall', { uid: 'u1', exerciseId: 'overall', facets: ['all'] });
  s('strengthBoards/bench__all/entries/u1', { uid: 'u1', name: 'Alex' });
  s('strengthBoards/bench__male/entries/u1', { uid: 'u1', name: 'Alex' });
  s('strengthBoards/bench__c_GB/entries/u1', { uid: 'u1', name: 'Alex' });
  s('strengthBoards/overall__all/entries/u1', { uid: 'u1', name: 'Alex' });
  s('strengthSets/e1_0_0', { uid: 'u1' }); s('strengthFlags/e1_0_0', { uid: 'u1', name: 'Alex' }); s('strengthEvents/e1', { uid: 'u1' });
  s('strengthChallenges/sc1/entries/u1', { uid: 'u1', name: 'Alex' });
  s('challenges/c1', { entryCount: 2, submissionCount: 2, verifiedCount: 1 });
  s('challenges/c1/entries/u1', { userId: 'u1', status: 'verified', submittedAt: 1 });
  s('challenges/c2', { entryCount: 1, submissionCount: 0, verifiedCount: 0 });
  s('challenges/c2/entries/u1', { userId: 'u1', status: 'entered' });
  s('challenges/c3', { entryCount: 4 });
  s('referralCodes/ALEX1', { uid: 'u1' }); s('referralJoins/u1', {}); s('referralJoins/u1/members/u9', {});
  s('referredBy/u1', { referrerUid: 'u2' }); s('referralJoins/u2/members/u1', {}); s('referralCredits/u1', { pendingCents: 500 });
  s('communityCredits/m1', { uid: 'u1' });
  s('programs/p_mine', { ownerId: 'u1', visibility: 'personal', name: 'My plan' });
  s('programs/p_shared', { ownerId: 'u1', visibility: 'public', name: 'Catalogue' });
  s('emailLog/a', { uid: 'u1', to: 'alex@example.com' }); s('emailLog/b', { to: 'alex@example.com' });
  // somebody else, who must be untouched
  s('strengthProfiles/u2', { uid: 'u2', challenges: ['sc1'] });
  s('strengthRatings/u2_bench', { uid: 'u2', exerciseId: 'bench', facets: ['all'] });
  s('strengthBoards/bench__all/entries/u2', { uid: 'u2', name: 'Sam' });
  s('strengthSets/e2_0_0', { uid: 'u2' }); s('strengthChallenges/sc1/entries/u2', { uid: 'u2' });
  s('challenges/c1/entries/u2', { userId: 'u2', status: 'entered' });
  s('referralCodes/SAM1', { uid: 'u2' }); s('referralRewards/u1', { referrerUid: 'u2', memberUid: 'u1' });
  s('programs/p_other', { ownerId: 'u2', visibility: 'personal' }); s('emailLog/c', { uid: 'u2', to: 'sam@example.com' });
});

describe('deleteExtraUserData', () => {
  it('removes the member from every strength board, with their ratings, sets, flags and profile', async () => {
    await deleteExtraUserData(f.db, 'u1', 'alex@example.com');
    for (const k of ['strengthProfiles/u1', 'strengthRatings/u1_bench', 'strengthRatings/u1_overall', 'strengthBoards/bench__all/entries/u1',
      'strengthBoards/bench__male/entries/u1', 'strengthBoards/bench__c_GB/entries/u1', 'strengthBoards/overall__all/entries/u1',
      'strengthSets/e1_0_0', 'strengthFlags/e1_0_0', 'strengthEvents/e1', 'strengthChallenges/sc1/entries/u1']) expect(has(k), k).toBe(false);
  });
  it('removes challenge entries and keeps the challenge counts true', async () => {
    await deleteExtraUserData(f.db, 'u1');
    expect(has('challenges/c1/entries/u1')).toBe(false); expect(has('challenges/c2/entries/u1')).toBe(false);
    expect(f.store.get('challenges/c1')).toMatchObject({ entryCount: 1, submissionCount: 1, verifiedCount: 0 });
    expect(f.store.get('challenges/c2')).toMatchObject({ entryCount: 0, submissionCount: 0, verifiedCount: 0 });
    expect(f.store.get('challenges/c3')).toEqual({ entryCount: 4 });
  });
  it('removes referral records, personal programs and the email log rows', async () => {
    await deleteExtraUserData(f.db, 'u1', 'alex@example.com');
    for (const k of ['referralCodes/ALEX1', 'referralJoins/u1', 'referralJoins/u1/members/u9', 'referredBy/u1', 'referralJoins/u2/members/u1',
      'referralCredits/u1', 'communityCredits/m1', 'programs/p_mine', 'emailLog/a', 'emailLog/b']) expect(has(k), k).toBe(false);
  });
  it('leaves shared programs, the referrer\'s earnings record and everybody else alone', async () => {
    await deleteExtraUserData(f.db, 'u1', 'alex@example.com');
    for (const k of ['programs/p_shared', 'referralRewards/u1', 'strengthProfiles/u2', 'strengthRatings/u2_bench', 'strengthBoards/bench__all/entries/u2',
      'strengthSets/e2_0_0', 'strengthChallenges/sc1/entries/u2', 'challenges/c1/entries/u2', 'referralCodes/SAM1', 'programs/p_other', 'emailLog/c']) expect(has(k), k).toBe(true);
  });
  it('does nothing for an account that has none of this', async () => {
    const before = f.store.size;
    expect(await deleteExtraUserData(f.db, 'nobody', 'none@example.com')).toBe(0);
    expect(f.store.size).toBe(before);
  });
});

describe('exportExtraUserData', () => {
  it('includes strength data, challenge entries, personal programs and referral records', async () => {
    const out = await exportExtraUserData(f.db, 'u1') as Record<string, any>;
    expect(out.strengthProfile).toMatchObject({ uid: 'u1' });
    expect(out.strengthRatings).toHaveLength(2); expect(out.strengthSets).toHaveLength(1);
    expect(out.challengeEntries.map((e: any) => e.challengeId).sort()).toEqual(['c1', 'c2']);
    expect(out.customPrograms.map((p: any) => p.id)).toEqual(['p_mine']);
    expect(out.referralCodes.map((c: any) => c.id)).toEqual(['ALEX1']); expect(out.referralCredit).toEqual({ pendingCents: 500 });
  });
});
