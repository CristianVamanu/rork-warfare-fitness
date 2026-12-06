'use client';

import { useCallback, useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { getIdToken } from 'firebase/auth';
import { lastDays, type DayMap } from '@/lib/healthTrends';
import type { HealthDaySummary } from '@/lib/native/health';
import { dropAndroidHeart } from '@/lib/healthHeart';
import { peekHistory, putHistory, heldWindow, subscribeHistory } from '@/lib/healthHistoryStore';

/**
 * The stored healthDays for the last `n` days, from the one shared copy for
 * this account (lib/healthHistoryStore). The server is read when there is no
 * copy, when this screen needs a longer window than the copy holds, when the
 * copy has gone stale, and when `reload()` is called (a manual Sync).
 * Docs are keyed {uid}_{date}, so a read is direct gets: no composite index.
 */
const STANDARD_WINDOW = 30;
const inFlight = new Map<string, Promise<void>>();

async function fetchHistory(uid: string, n: number): Promise<void> {
  const key = `${uid}:${n}`;
  const running = inFlight.get(key);
  if (running) return running;
  const run = (async () => {
    const startedAt = Date.now();
    const dates = lastDays(n);
    const m: DayMap = new Map();
    let ok = false;
    try {
      const user = auth.currentUser;
      if (!user || user.uid !== uid) return;
      const token = await getIdToken(user);
      const res = await fetch(`/api/health/days?dates=${dates.join(',')}`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const json = await res.json() as { days: HealthDaySummary[] };
        for (const d of json.days) if (d?.date) m.set(d.date, dropAndroidHeart(d));
        ok = true;
      } else {
        // Fallback: direct reads (work wherever the healthDays rule is published).
        const snaps = await Promise.all(dates.map(d => getDoc(doc(db, 'healthDays', `${uid}_${d}`)).catch(() => null)));
        snaps.forEach((s, i) => { if (s?.exists()) m.set(dates[i], dropAndroidHeart(s.data() as HealthDaySummary)); });
        ok = snaps.some((s) => s !== null);
      }
    } catch { /* leave what is showing; the next load retries */ }
    // Still this account? A read that outlived a sign-out is dropped.
    if (auth.currentUser?.uid !== uid) return;
    // A failed read keeps what was already showing rather than blanking it.
    if (ok || !heldWindow(uid)) putHistory(uid, n, m, startedAt);
  })().finally(() => { inFlight.delete(key); });
  inFlight.set(key, run);
  return run;
}

export function useHealthHistory(uid: string | undefined, n = 30) {
  const read = useCallback(() => {
    const hit = uid ? peekHistory(uid, n) : null;
    return { days: hit?.days ?? EMPTY, loaded: !!hit };
  }, [uid, n]);
  const [state, setState] = useState(read);
  // Every screen follows the shared copy: a sync on Home updates Body too.
  useEffect(() => { setState(read()); return subscribeHistory(() => setState(read())); }, [read]);

  /** force (the default): read the server now, e.g. after a manual Sync. */
  const reload = useCallback(async (force = true) => {
    if (!uid) return;
    const hit = peekHistory(uid, n);
    if (!force && hit?.fresh) return;
    // Never shrink the shared copy, and always read at least the standard
    // month: Home mounts a 15-day and a 30-day screen together, and with one
    // window they share one request instead of making two.
    await fetchHistory(uid, Math.max(n, heldWindow(uid), STANDARD_WINDOW));
    // No copy even after the read (it failed, with nothing to keep): still
    // "loaded", so screens stop waiting, as before.
    setState((s) => (s.loaded ? s : { ...read(), loaded: true }));
  }, [uid, n, read]);

  useEffect(() => { void reload(false); }, [reload]);

  return { days: state.days, loaded: state.loaded, reload };
}
const EMPTY: DayMap = new Map();

// v2: forces one fresh 30-day read after the clock-change fix.
const BACKFILL_KEY = 'wf-health-backfill-v2';

/**
 * How many days to read from the phone on this sync: the full month once a
 * day (so the baseline and charts fill in, and late-arriving watch data is
 * picked up), otherwise the last 3.
 */
export function syncWindow(): number {
  try {
    const today = new Date().toDateString();
    if (localStorage.getItem(BACKFILL_KEY) === today) return 3;
    return 30;
  } catch { return 3; }
}

export function markBackfilled() {
  try { localStorage.setItem(BACKFILL_KEY, new Date().toDateString()); } catch { /* storage blocked */ }
}
