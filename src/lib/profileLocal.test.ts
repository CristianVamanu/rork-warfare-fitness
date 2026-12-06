import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

const getDoc = vi.fn(), getDocFromCache = vi.fn();
vi.mock('firebase/firestore', () => ({ doc: (_db: unknown, c: string, id: string) => `${c}/${id}`, getDoc: (r: unknown) => getDoc(r), getDocFromCache: (r: unknown) => getDocFromCache(r) }));
vi.mock('./firebase', () => ({ db: {} }));

import { ownProfileForDisplay } from './profileLocal';

const snap = (data?: Record<string, unknown>) => ({ exists: () => data !== undefined, data: () => data });
beforeEach(() => { getDoc.mockReset(); getDocFromCache.mockReset(); });

describe('own profile for display', () => {
  it('uses the app\'s local copy and does not read the server', async () => {
    getDocFromCache.mockResolvedValue(snap({ displayName: 'Cris', trainerId: 't1' }));
    expect(await ownProfileForDisplay('u1')).toEqual({ displayName: 'Cris', trainerId: 't1' });
    expect(getDocFromCache).toHaveBeenCalledWith('users/u1');
    expect(getDoc).not.toHaveBeenCalled();
  });
  it('reads the server when the document is not in the local copy', async () => {
    getDocFromCache.mockRejectedValue(new Error('Failed to get document from cache'));
    getDoc.mockResolvedValue(snap({ displayName: 'Server' }));
    expect(await ownProfileForDisplay('u1')).toEqual({ displayName: 'Server' });
    expect(getDoc).toHaveBeenCalledTimes(1);
  });
  it('reads the server when the local copy says the document does not exist', async () => {
    getDocFromCache.mockResolvedValue(snap(undefined));
    getDoc.mockResolvedValue(snap({ trainerId: 't9' }));
    expect(await ownProfileForDisplay('u1')).toEqual({ trainerId: 't9' });
  });
  it('a server failure still reaches the caller, as before', async () => {
    getDocFromCache.mockRejectedValue(new Error('no cache'));
    getDoc.mockRejectedValue(new Error('offline'));
    await expect(ownProfileForDisplay('u1')).rejects.toThrow('offline');
  });
});

describe('only display-only helpers use the local copy', () => {
  const fn = (file: string, name: string) => {
    const s = readFileSync(file, 'utf8'); const i = s.search(new RegExp(`(async )?function ${name}\\b`));
    expect(i, `${name} in ${file}`).toBeGreaterThan(-1);
    const next = s.slice(i + 10).search(/\n(export )?(async )?function \w+/);
    return s.slice(i, next === -1 ? undefined : i + 10 + next);
  };
  it.each([
    ['src/lib/actions.ts', 'getTrainerId'], ['src/lib/actions.ts', 'getDisplayName'], ['src/lib/firestore.ts', 'getUserGoals'],
  ])('%s %s reads the local copy', (file, name) => {
    expect(fn(file, name)).toContain('ownProfileForDisplay(');
  });
  it.each([
    ['src/lib/actions.ts', 'logMealAction'], ['src/lib/actions.ts', 'recordWeight'],
    ['src/lib/firestore.ts', 'enrollInProgram'], ['src/lib/firestore.ts', 'incrementProgramWorkouts'], ['src/lib/firestore.ts', 'getUserDoc'],
    ['src/lib/firestore.ts', 'resetDaysWithoutGoal'], ['src/lib/firestore.ts', 'deleteDaysWithoutGoal'], ['src/lib/firestore.ts', 'getAllProgramProgress'],
    ['src/lib/achievements.ts', 'checkAndAwardAchievements'], ['src/lib/quests.ts', 'checkAndAwardQuests'],
  ])('%s %s (reads before it writes, or is a deliberate refresh) still reads the server', (file, name) => {
    const body = fn(file, name);
    expect(body).not.toContain('ownProfileForDisplay(');
    expect(body).not.toContain('getDocFromCache(');
  });
  it('the local copy is used in exactly three places', () => {
    const uses = ['src/lib/actions.ts', 'src/lib/firestore.ts', 'src/lib/achievements.ts', 'src/lib/quests.ts', 'src/lib/events.ts']
      .map((f) => (readFileSync(f, 'utf8').match(/ownProfileForDisplay\(/g) ?? []).length).reduce((a, b) => a + b, 0);
    expect(uses).toBe(3);
  });
});
