import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/firebase', () => ({ auth: { currentUser: null } }));
vi.mock('firebase/auth', () => ({ getIdToken: async () => 'token' }));

import { storeCheckWorthwhile } from './storeSync';

const NOW = Date.parse('2026-12-04T18:00:00Z');
const DAY = 86_400_000;
const base = { paying: false, staff: false, source: undefined as string | undefined, expiresAtMs: null as number | null, storeSignup: false, inApp: false, now: NOW };

describe('when opening the app checks a store membership with the server', () => {
  it('never for a paying member or staff', () => {
    expect(storeCheckWorthwhile({ ...base, paying: true, source: 'google_play', expiresAtMs: NOW - DAY })).toBe(false);
    expect(storeCheckWorthwhile({ ...base, staff: true, storeSignup: true, inApp: true })).toBe(false);
  });
  it('for a store membership that ran out in the last 30 days, on any platform', () => {
    expect(storeCheckWorthwhile({ ...base, source: 'google_play', expiresAtMs: NOW - 5 * DAY })).toBe(true);
    expect(storeCheckWorthwhile({ ...base, source: 'google_play', expiresAtMs: NOW - 45 * DAY })).toBe(false);
  });
  it('for an app-made account that has never had a membership, inside the app only', () => {
    expect(storeCheckWorthwhile({ ...base, storeSignup: true, inApp: true })).toBe(true);
    expect(storeCheckWorthwhile({ ...base, storeSignup: true, inApp: false })).toBe(false);
  });
  it('not for a website account, or a lapsed card membership', () => {
    expect(storeCheckWorthwhile({ ...base, inApp: true })).toBe(false);
    expect(storeCheckWorthwhile({ ...base, source: 'stripe', expiresAtMs: NOW - DAY, inApp: true })).toBe(false);
  });
});
