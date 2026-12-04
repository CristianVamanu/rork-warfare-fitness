import { describe, it, expect } from 'vitest';
// The exact module the production script runs.
import { classify, accessAfterFix } from '../../scripts/lib/androidMarkerFix.mjs';

const ts = (iso: string) => ({ toMillis: () => Date.parse(iso) });

describe('Android sign-up marker fix', () => {
  it('fixes only android markers from 4 Dec; reports anything else; skips everyone else', () => {
    expect(classify({ signupPlatform: 'android', createdAt: ts('2026-12-04T10:15:00Z') }).action).toBe('fix');
    expect(classify({ signupPlatform: 'ios', createdAt: ts('2026-12-04T10:15:00Z') }).action).toBe('skip');
    expect(classify({ createdAt: ts('2026-12-04T10:15:00Z') }).action).toBe('skip');
    expect(classify(null).action).toBe('skip');
    expect(classify({ signupPlatform: 'android', createdAt: ts('2026-11-20T10:00:00Z') }).action).toBe('review');
    expect(classify({ signupPlatform: 'android' }).action).toBe('review');
  });
  it('reports what the account gets afterwards; a paying member stays paying', () => {
    const now = Date.parse('2026-12-05T12:00:00Z');
    const created = ts('2026-12-04T10:00:00Z');
    expect(accessAfterFix({ createdAt: created, membership: { status: 'active', source: 'google_play', expiresAt: ts('2027-01-04T00:00:00Z') } }, { enabled: true, trialDays: 7 }, now).kind).toBe('paying');
    expect(accessAfterFix({ createdAt: created }, { enabled: true, trialDays: 7 }, now)).toEqual({ kind: 'free-trial', detail: 'no-card trial, 6 day(s) left' });
    expect(accessAfterFix({ createdAt: created }, { enabled: true, trialDays: 7, cardUpFrontTrial: true }, now).kind).toBe('card-trial');
    expect(accessAfterFix({ createdAt: created }, { enabled: false }, now).kind).toBe('open');
  });
});
