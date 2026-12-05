import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';

const verify = vi.fn();
const sync = vi.fn();
const limit = vi.fn();
const profile = { current: {} as Record<string, unknown> };

vi.mock('@/lib/verifyAdmin', () => ({ verifyAuthedNotTfaPending: (...a: unknown[]) => verify(...a) }));
vi.mock('@/lib/revenuecatSync', () => ({ syncStoreMembership: (...a: unknown[]) => sync(...a) }));
vi.mock('@/lib/rateLimit', () => ({ rateLimit: (...a: unknown[]) => limit(...a) }));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminApp: () => ({}),
  getAdminDb: () => ({ collection: () => ({ doc: () => ({ get: async () => ({ data: () => profile.current }) }) }) }),
}));

import { POST } from './route';

const call = (init: { token?: string; body?: unknown; query?: string } = {}) => POST(new NextRequest(`https://warfarefitness.com/api/revenuecat/sync${init.query ?? ''}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}) },
  body: init.body === undefined ? undefined : JSON.stringify(init.body),
}));

beforeEach(() => {
  verify.mockReset(); sync.mockReset(); limit.mockReset(); profile.current = {};
  limit.mockResolvedValue({ allowed: true, remaining: 5, retryAfterSeconds: 60 });
  sync.mockResolvedValue({ status: 'active', access: true, changed: true, action: 'grant', reason: 'RevenueCat shows an active subscription' });
});

describe('POST /api/revenuecat/sync', () => {
  it('8. refuses a missing or invalid Firebase token and asks RevenueCat nothing', async () => {
    verify.mockResolvedValue({ error: 'Invalid or expired token', status: 401 });
    const res = await call({ token: 'forged' });
    expect(res.status).toBe(401);
    expect(sync).not.toHaveBeenCalled();
    verify.mockResolvedValue({ error: 'Missing authorization header', status: 401 });
    expect((await call()).status).toBe(401);
    expect(sync).not.toHaveBeenCalled();
  });

  it('refuses a session still waiting for its 2FA code', async () => {
    verify.mockResolvedValue({ error: '2FA verification required', status: 403 });
    expect((await call({ token: 't' })).status).toBe(403);
    expect(sync).not.toHaveBeenCalled();
  });

  it('9. syncs the account in the token, whatever user id, product or claim the client sends', async () => {
    verify.mockResolvedValue({ uid: 'me', emailVerified: true });
    const res = await call({
      token: 't', query: '?uid=victim&app_user_id=victim',
      body: { uid: 'victim', userId: 'victim', app_user_id: 'victim', entitlement: 'warfare_fitness_pro', productId: 'wf_yearly', purchased: true, status: 'active' },
    });
    expect(res.status).toBe(200);
    expect(sync).toHaveBeenCalledTimes(1);
    expect(sync.mock.calls[0][1]).toBe('me');
    expect(sync.mock.calls[0].length).toBe(2); // the database and the verified uid: no options from the request
    expect(limit.mock.calls[0][0]).toMatchObject({ key: 'me' });
  });

  it('answers with the outcome only, never the reason or anything from RevenueCat', async () => {
    verify.mockResolvedValue({ uid: 'me', emailVerified: true });
    const body = await (await call({ token: 't' })).json();
    expect(body).toEqual({ status: 'active', access: true, changed: true });
  });

  it('with access, sends back the stored membership so the app can unlock on this answer', async () => {
    verify.mockResolvedValue({ uid: 'me', emailVerified: true });
    const exp = new Date(Date.now() + 86_400_000);
    profile.current = { role: 'user', email: 'x@y.z', membership: { status: 'active', expiresAt: exp, source: 'google_play', store: 'app_store', inStoreTrial: true, lastEventCreated: 5 } };
    const body = await (await call({ token: 't' })).json();
    expect(body).toEqual({ status: 'active', access: true, changed: true, membership: { status: 'active', expiresAtMs: exp.getTime(), source: 'google_play', store: 'app_store', inStoreTrial: true } });
  });

  it('sends no membership when the stored record does not grant access (e.g. access comes from coaching)', async () => {
    verify.mockResolvedValue({ uid: 'me', emailVerified: true });
    profile.current = { membership: { status: 'none' }, coaching: { status: 'active' } };
    const body = await (await call({ token: 't' })).json();
    expect(body.membership).toBeUndefined();
  });

  it('sends no membership without access', async () => {
    verify.mockResolvedValue({ uid: 'me', emailVerified: true });
    sync.mockResolvedValue({ status: 'none', access: false, changed: false, action: 'keep', reason: 'x' });
    profile.current = { membership: { status: 'active' } };
    const body = await (await call({ token: 't' })).json();
    expect(body).toEqual({ status: 'none', access: false, changed: false });
  });

  it('when checked too often, answers from the record without asking RevenueCat', async () => {
    verify.mockResolvedValue({ uid: 'me', emailVerified: true });
    limit.mockResolvedValue({ allowed: false, remaining: 0, retryAfterSeconds: 30 });
    profile.current = { membership: { status: 'active' } };
    const res = await call({ token: 't' });
    expect(await res.json()).toEqual({ status: 'unconfirmed', access: true, changed: false, limited: true });
    expect(res.headers.get('Retry-After')).toBe('30');
    expect(sync).not.toHaveBeenCalled();
  });

  it('a failure inside the sync is a 502 that grants nothing', async () => {
    verify.mockResolvedValue({ uid: 'me', emailVerified: true });
    sync.mockRejectedValue(new Error('boom'));
    const res = await call({ token: 't' });
    expect(res.status).toBe(502);
    expect((await res.json()).access).toBe(false);
  });
});
