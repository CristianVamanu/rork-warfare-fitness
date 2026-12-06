import { describe, it, expect, beforeEach } from 'vitest';
import { peekHistory, putHistory, mergeSynced, clearHistory, heldWindow, subscribeHistory, HISTORY_FRESH_MS } from './healthHistoryStore';
import { changedDays, markSent, forgetSent } from './healthSent';
import { dropAndroidHeart, HEART_FIELDS } from './healthHeart';
import { lastDays, type DayMap } from './healthTrends';
import type { HealthDaySummary } from './native/health';

type Day = HealthDaySummary;
const NOW = new Date(2026, 11, 6, 12).getTime();
const dates = lastDays(30, new Date(NOW));
const today = dates[dates.length - 1], yesterday = dates[dates.length - 2];
const day = (date: string, extra: Partial<Day> = {}): Day => ({ date, source: 'healthkit', ...extra } as Day);

/** The server, as api/health/sync and api/health/days behave, counting what it is asked to do. */
function fakeServer() {
  const docs = new Map<string, Record<string, unknown>>();
  const stats = { writes: 0, reads: 0, posts: 0, gets: 0 };
  return {
    stats, docs,
    sync(uid: string, days: Day[]) {
      stats.posts++;
      for (const d of days) {
        const fields: Record<string, unknown> = Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined));
        const cur = { ...(docs.get(`${uid}_${d.date}`) ?? {}), ...fields };
        if (d.source === 'healthconnect') for (const f of HEART_FIELDS) delete cur[f];
        docs.set(`${uid}_${d.date}`, cur); stats.writes++;
      }
    },
    days(uid: string, n: number): DayMap {
      stats.gets++;
      const m: DayMap = new Map();
      for (const date of lastDays(n, new Date(NOW))) { stats.reads++; const d = docs.get(`${uid}_${date}`); if (d) m.set(date, dropAndroidHeart(d as unknown as Day)); }
      return m;
    },
  };
}
const asObj = (m: DayMap) => Object.fromEntries([...m.entries()].sort());

/** One automatic sync as native/health syncHealth does it. `ok` false = the request failed (offline). */
function tick(server: ReturnType<typeof fakeServer>, uid: string, read: Day[], opts: { full?: boolean; ok?: boolean } = {}) {
  const toSend = opts.full ? read : changedDays(uid, read);
  if (!toSend.length) return 0;
  if (opts.ok === false) return -1;
  server.sync(uid, toSend); markSent(uid, toSend); mergeSynced(uid, toSend, NOW);
  return toSend.length;
}

beforeEach(() => { clearHistory(); forgetSent(); });

describe('shared health history', () => {
  it('one copy serves a 15-day screen and a 30-day screen; a longer window than held is a miss', () => {
    putHistory('a', 15, new Map([[today, day(today, { steps: 1 })]]), NOW, NOW);
    expect(peekHistory('a', 15, NOW)!.days.get(today)!.steps).toBe(1);
    expect(peekHistory('a', 30, NOW)).toBeNull();
    putHistory('a', 30, new Map([[today, day(today, { steps: 2 })]]), NOW, NOW);
    expect(peekHistory('a', 15, NOW)!.days).toBe(peekHistory('a', 30, NOW)!.days);
    expect(heldWindow('a')).toBe(30);
  });
  it('goes stale after the freshness window, so another device\'s sync is picked up', () => {
    putHistory('a', 30, new Map(), NOW, NOW);
    expect(peekHistory('a', 30, NOW + HISTORY_FRESH_MS - 1)!.fresh).toBe(true);
    expect(peekHistory('a', 30, NOW + HISTORY_FRESH_MS + 1)!.fresh).toBe(false);
  });
  it('account isolation: one account never sees another\'s days, and a sync for another account is not merged in', () => {
    putHistory('a', 30, new Map([[today, day(today, { steps: 111 })]]), NOW, NOW);
    expect(peekHistory('b', 15, NOW)).toBeNull();
    expect(mergeSynced('b', [day(today, { steps: 999 })], NOW)).toBe(false);
    expect(peekHistory('a', 30, NOW)!.days.get(today)!.steps).toBe(111);
    // b's first read lands (it began before both syncs). a's recent sync of
    // yesterday must not leak into it; b's own confirmed sync of today is kept.
    mergeSynced('a', [day(yesterday, { steps: 222 })], NOW);
    putHistory('b', 30, new Map([[today, day(today, { steps: 5 })], [yesterday, day(yesterday, { steps: 7 })]]), NOW - 1000, NOW);
    expect(peekHistory('b', 30, NOW)!.days.get(yesterday)!.steps).toBe(7);
    expect(peekHistory('b', 30, NOW)!.days.get(today)!.steps).toBe(999);
    expect(peekHistory('a', 30, NOW)).toBeNull();
  });
  it('tells every screen when it changes', () => {
    let calls = 0; const off = subscribeHistory(() => { calls++; });
    putHistory('a', 30, new Map(), NOW, NOW); mergeSynced('a', [day(today, { steps: 1 })], NOW);
    off(); mergeSynced('a', [day(today, { steps: 2 })], NOW);
    expect(calls).toBe(2);
  });
  it('a server read that began before a sync does not undo it', () => {
    putHistory('a', 30, new Map(), NOW - 5000, NOW - 5000);
    const startedAt = NOW - 100;                 // screen starts a read...
    mergeSynced('a', [day(today, { steps: 700 })], NOW); // ...a sync is confirmed meanwhile...
    putHistory('a', 30, new Map([[today, day(today, { steps: 650 })]]), startedAt, NOW + 50); // ...the read returns the older value
    expect(peekHistory('a', 30, NOW + 50)!.days.get(today)!.steps).toBe(700);
  });
});

describe('sync ticks against the server (what is written, what is read, and that the screens match the server)', () => {
  it('first sync, quiet ticks, a change, a failed send, the daily full sync', () => {
    const server = fakeServer();
    // The app opens: screens load the month once.
    putHistory('a', 30, server.days('a', 30), NOW, NOW);
    expect(server.stats).toMatchObject({ reads: 30, gets: 1 });

    // First sync of the day: the full 30 days are sent.
    const month = dates.map((d, i) => day(d, { steps: 1000 + i, sleepMinutes: 400 }));
    expect(tick(server, 'a', month, { full: true })).toBe(30);
    expect(asObj(peekHistory('a', 30, NOW)!.days)).toEqual(asObj(server.days('a', 30)));

    // Ten quiet two-minute ticks: nothing changed on the phone.
    const before = { ...server.stats };
    const last3 = month.slice(-3);
    for (let i = 0; i < 10; i++) expect(tick(server, 'a', last3)).toBe(0);
    expect(server.stats).toEqual(before); // no request, no write, no read

    // Steps move today: one day is sent, one document written, nothing read back.
    const moved = [...last3.slice(0, 2), { ...last3[2], steps: 5555 }];
    expect(tick(server, 'a', moved)).toBe(1);
    expect(server.stats.writes - before.writes).toBe(1);
    expect(server.stats.reads).toBe(before.reads);
    expect(peekHistory('a', 30, NOW)!.days.get(today)!.steps).toBe(5555);

    // Offline: the send fails. Nothing is remembered, the screens keep the last confirmed value,
    // and the next tick sends it.
    const again = [...moved.slice(0, 2), { ...moved[2], steps: 6000 }];
    expect(tick(server, 'a', again, { ok: false })).toBe(-1);
    expect(peekHistory('a', 30, NOW)!.days.get(today)!.steps).toBe(5555);
    expect(tick(server, 'a', again)).toBe(1);
    expect(server.docs.get(`a_${today}`)!.steps).toBe(6000);

    // Whatever happened, the screens show exactly what the server holds.
    expect(asObj(peekHistory('a', 30, NOW)!.days)).toEqual(asObj(server.days('a', 30)));
  });

  it('the merge is the server\'s merge: a field the phone has no value for keeps what was stored', () => {
    const server = fakeServer();
    server.sync('a', [day(yesterday, { steps: 9000, weightKg: 81.2, sleepMinutes: 430 })]); // e.g. from another device
    putHistory('a', 30, server.days('a', 30), NOW, NOW);
    tick(server, 'a', [day(yesterday, { steps: 9100 })]); // this phone knows steps only
    const shown = peekHistory('a', 30, NOW)!.days.get(yesterday)!;
    expect(shown).toMatchObject({ steps: 9100, weightKg: 81.2, sleepMinutes: 430 });
    expect(asObj(peekHistory('a', 30, NOW)!.days)).toEqual(asObj(server.days('a', 30)));
  });

  it('Android: heart readings are never kept, on the server or on screen', () => {
    const server = fakeServer();
    server.sync('a', [day(today, { steps: 10, avgHeartRate: 70, restingHeartRate: 55 })]);
    putHistory('a', 30, server.days('a', 30), NOW, NOW);
    tick(server, 'a', [{ ...day(today, { steps: 20, avgHeartRate: 71 }), source: 'healthconnect' } as Day]);
    const shown = peekHistory('a', 30, NOW)!.days.get(today)! as unknown as Record<string, unknown>;
    for (const f of HEART_FIELDS) expect(shown[f]).toBeUndefined();
    expect(asObj(peekHistory('a', 30, NOW)!.days)).toEqual(asObj(server.days('a', 30)));
  });

  it('account switch on one phone: the second account sends everything to its own documents only', () => {
    const server = fakeServer();
    const d3 = dates.slice(-3).map((d) => day(d, { steps: 100 }));
    tick(server, 'a', d3);
    const writesAfterA = server.stats.writes;
    expect(tick(server, 'b', d3)).toBe(3);
    expect(server.stats.writes - writesAfterA).toBe(3);
    expect([...server.docs.keys()].filter((k) => k.startsWith('b_'))).toHaveLength(3);
    expect(server.docs.get(`a_${today}`)!.steps).toBe(100);
  });

  it('a sync before any screen has loaded: nothing is invented, the first read brings it', () => {
    const server = fakeServer();
    tick(server, 'a', [day(today, { steps: 42 })]);
    expect(peekHistory('a', 15, NOW)).toBeNull();
    putHistory('a', 30, server.days('a', 30), NOW, NOW);
    expect(peekHistory('a', 15, NOW)!.days.get(today)!.steps).toBe(42);
  });
});
