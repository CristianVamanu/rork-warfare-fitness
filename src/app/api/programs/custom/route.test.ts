import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';

/** Deleting a built program: only the member's own, never a library program or someone else's. */
const docs = new Map<string, Record<string, unknown>>();
let caller: { uid: string } | { error: string; status: number } = { uid: 'me' };

vi.mock('@/lib/verifyAdmin', () => ({ verifyAuthedNotTfaPending: async () => caller }));
vi.mock('@/lib/rateLimit', () => ({ rateLimit: async () => ({ allowed: true }) }));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminApp: () => ({}),
  getAdminDb: () => ({ collection: (c: string) => ({ doc: (id: string) => ({
    get: async () => ({ exists: docs.has(`${c}/${id}`), data: () => docs.get(`${c}/${id}`) }),
    delete: async () => { docs.delete(`${c}/${id}`); },
  }) }) }),
}));

import { DELETE } from './route';

const del = (id: string) => DELETE(new NextRequest(`https://x/api/programs/custom?id=${encodeURIComponent(id)}`, { method: 'DELETE' }));

beforeEach(() => {
  docs.clear(); caller = { uid: 'me' };
  docs.set('users/me', { activeProgram: { programId: 'current' } });
  docs.set('programs/mine', { ownerId: 'me', visibility: 'personal', name: 'Mine' });
  docs.set('programs/current', { ownerId: 'me', visibility: 'personal', name: 'Current' });
  docs.set('programs/theirs', { ownerId: 'someone-else', visibility: 'personal', name: 'Theirs' });
  docs.set('programs/library', { name: 'Alpha Bulk', isPublic: true });
  docs.set('programs/library-owned', { ownerId: 'me', visibility: 'public', name: 'Published' });
});

describe('DELETE /api/programs/custom', () => {
  it("deletes the caller's own built program", async () => {
    expect((await del('mine')).status).toBe(200);
    expect(docs.has('programs/mine')).toBe(false);
  });
  it("refuses another member's program and leaves it in place", async () => {
    expect((await del('theirs')).status).toBe(404);
    expect(docs.has('programs/theirs')).toBe(true);
  });
  it('refuses a library program, even one carrying the caller as owner', async () => {
    expect((await del('library')).status).toBe(404);
    expect((await del('library-owned')).status).toBe(404);
    expect(docs.has('programs/library')).toBe(true);
    expect(docs.has('programs/library-owned')).toBe(true);
  });
  it('refuses the program the member is currently on', async () => {
    const res = await del('current');
    expect(res.status).toBe(400);
    expect(docs.has('programs/current')).toBe(true);
  });
  it('refuses a missing or malformed id', async () => {
    expect((await del('nope')).status).toBe(404);
    expect((await del('a/b')).status).toBe(404);
    expect((await del('')).status).toBe(400);
  });
  it('refuses someone who is not signed in', async () => {
    caller = { error: 'Missing authorization header', status: 401 };
    expect((await del('mine')).status).toBe(401);
    expect(docs.has('programs/mine')).toBe(true);
  });
});
