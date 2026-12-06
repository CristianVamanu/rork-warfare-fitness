import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import type { Firestore } from 'firebase-admin/firestore';
import { createShadow, shadowReasons } from './hourlyShadow';
import { recordShadowRun } from './hourlyShadowReport';

const off = { atSendHour: false, inDailyChallenge: false };

describe('shadow selection', () => {
  it('gives each reason a narrower selection would read a user for', () => {
    expect(shadowReasons({ id: 'a' }, off)).toEqual([]);
    expect(shadowReasons({ id: 'a' }, { ...off, atSendHour: true })).toEqual(['hour']);
    expect(shadowReasons({ id: 'a', checkoutIntent: { planId: 'x' } }, off)).toEqual(['checkout']);
    expect(shadowReasons({ id: 'a', ripzChallenge: { startedOn: '2026-12-01' } }, off)).toEqual(['ripz']);
    expect(shadowReasons({ id: 'a' }, { ...off, inDailyChallenge: true })).toEqual(['daily']);
    expect(shadowReasons({ id: 'a', checkoutIntent: {}, ripzChallenge: {} }, { atSendHour: true, inDailyChallenge: true })).toEqual(['hour', 'checkout', 'ripz', 'daily']);
  });

  it('counts who would be read, who was acted on, and reports every user acted on without a reason', () => {
    const s = createShadow();
    s.see({ id: 'hour', timezone: 'Europe/London' }, { ...off, atSendHour: true });
    s.see({ id: 'checkout', timezone: 'Europe/London', checkoutIntent: {} }, off);
    s.see({ id: 'quiet', timezone: 'Europe/London' }, off);
    s.see({ id: 'missed1' }, off);
    s.see({ id: 'missed2', timezone: 'Asia/Tokyo' }, off);
    s.act('hour', 'streak'); s.act('hour', 'weekly_recap'); s.act('checkout', 'checkout_recovery');
    s.act('missed1', 'trial_ending'); s.act('missed2', 'streak'); s.act('missed2', 'streak'); s.act('missed2', 'ai_motivation');
    const r = s.result();
    expect(r).toMatchObject({ users: 5, selected: 2, acted: 4, noTimezone: 1, byReason: { hour: 1, checkout: 1, ripz: 0, daily: 0 } });
    expect(r.missed).toEqual([{ id: 'missed1', what: ['trial_ending'] }, { id: 'missed2', what: ['ai_motivation', 'streak'] }]);
  });

  it('no discrepancy when everyone acted on had a reason', () => {
    const s = createShadow();
    s.see({ id: 'a', timezone: 'UTC' }, { ...off, atSendHour: true }); s.act('a', 'streak');
    s.see({ id: 'b', timezone: 'UTC' }, off);
    expect(s.result().missed).toEqual([]);
  });

  it('an action for a user never seen is a discrepancy, not ignored', () => {
    const s = createShadow(); s.act('ghost', 'streak');
    expect(s.result().missed).toEqual([{ id: 'ghost', what: ['streak'] }]);
  });
});

describe('the hourly route marks every write to a user', () => {
  const src = readFileSync('src/app/api/notifications/process/route.ts', 'utf8').split('\n');
  const from = src.findIndex((l) => l.includes('const sendSequenceStep = async'));
  const to = src.findIndex((l) => l.includes('// ── Shadow result'));
  it('finds the section', () => { expect(from).toBeGreaterThan(0); expect(to).toBeGreaterThan(from); });
  it('every users/{id} write in the per-user work has a shadow mark on the line before it', () => {
    const writes = src.map((l, i) => ({ l, i })).filter(({ l, i }) => i > from && i < to && /db\.collection\('users'\)\.doc\(u\.id[^)]*\)\.(update|set)\(/.test(l));
    expect(writes.length).toBeGreaterThanOrEqual(11);
    for (const w of writes) expect(src[w.i - 1], `line ${w.i + 1}: ${w.l.trim().slice(0, 70)}`).toMatch(/shadow\.act\(String\(u\.id\), /);
  });
  it('each user is seen once, before any of its work, and a forced run is not compared', () => {
    const see = src.filter((l) => l.includes('shadow.see(')).length;
    expect(see).toBe(1);
    const seeAt = src.findIndex((l) => l.includes('shadow.see(')), firstWork = src.findIndex((l) => l.includes('const recoveryStep = checkoutRecoveryStep(u)'));
    expect(seeAt).toBeLessThan(firstWork);
    expect(src.slice(to, to + 6).join('\n')).toMatch(/if \(!force\)/);
  });
});

describe('shadow evidence', () => {
  function fakeDb() {
    const docs = new Map<string, Record<string, unknown>>(); const writes: string[] = [];
    const ref = (path: string) => ({ get: async () => ({ exists: docs.has(path), data: () => docs.get(path) }), set: async (v: Record<string, unknown>) => { writes.push(path); docs.set(path, { ...(docs.get(path) ?? {}), ...v }); } });
    return { db: { doc: (p: string) => ref(p), collection: (c: string) => ({ doc: (id: string) => ref(`${c}/${id}`) }) } as unknown as Firestore, docs, writes };
  }
  const base = { users: 100, selected: 7, byReason: { hour: 5, checkout: 1, ripz: 1, daily: 0 }, acted: 3, noTimezone: 2 };
  it('a clean run writes the totals and nothing else', async () => {
    const f = fakeDb();
    await recordShadowRun(f.db, { ...base, missed: [] });
    expect(f.writes).toEqual(['system/hourlyShadow']);
    expect(f.docs.get('system/hourlyShadow')!.lastRun).toMatchObject({ users: 100, wouldHaveRead: 7, discrepancies: 0, noTimezone: 2 });
  });
  it('a run with discrepancies also files one Errors row naming every user', async () => {
    const f = fakeDb();
    await recordShadowRun(f.db, { ...base, missed: [{ id: 'u1', what: ['streak'] }, { id: 'u2', what: ['ai_motivation', 'streak'] }] });
    expect(f.writes).toHaveLength(2);
    const row = [...f.docs.entries()].find(([k]) => k.startsWith('errorReports/'))![1];
    expect(row.message).toMatch(/would have missed/);
    expect(row.stack).toContain('u1: streak');
    expect(row.stack).toContain('u2: ai_motivation, streak');
    expect(row.resolved).toBe(false);
  });
});
