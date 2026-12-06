/**
 * Event system — single write path for all user activity tracking.
 * All tracking actions must call createEvent(); stats are derived from events.
 */

import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocFromCache,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import type { EventType, StatsCache } from '@/types';
import { reportIssue } from '@/lib/reportIssue';
import { narrowPlan, sumPayload, serialByKey } from '@/lib/statsNarrow';

/** The full-scan fallback is reported once per page load, not on every write. */
let scanReported = false;

const STREAK_FREEZE_GRANT_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

export interface EventPayload extends Record<string, unknown> {}

// ---------------------------------------------------------------------------
// createEvent — with single retry on transient failures (Task 7)
// ---------------------------------------------------------------------------

export async function createEvent(data: {
  type: EventType;
  userId: string;
  trainerId: string;
  payload: EventPayload;
  // Backdates the event for manual entries logged against a past date (e.g.
  // "log this meal for yesterday") — omit for the normal case of logging
  // something that just happened, which always uses the server clock.
  createdAt?: Date;
  /** A fixed id chosen by the caller, so a queued workout uploaded later
   *  (offline outbox) can tell whether its event already reached the server. */
  id?: string;
}): Promise<string> {
  let lastErr: unknown;
  const { createdAt: backdatedAt, id: fixedId, ...rest } = data;

  // A fixed, client-generated ID (no network round-trip to allocate one) —
  // written with setDoc instead of addDoc so the retry below is idempotent.
  // With addDoc, a request that actually reached Firestore but whose
  // acknowledgment never made it back to the client (a real risk on flaky
  // gym wifi/cell) would throw here anyway, and the retry then created a
  // SECOND event doc for the same logical action — e.g. one real workout
  // completion counted as 2 in recomputeStatsCache's totalWorkouts, which
  // just counts WORKOUT_COMPLETED docs. Retrying a setDoc to the same ID
  // just overwrites identical data instead of duplicating it.
  const ref = fixedId ? doc(db, 'events', fixedId) : doc(collection(db, 'events'));

  for (let attempt = 0; attempt <= 1; attempt++) {
    try {
      await setDoc(ref, {
        ...rest,
        createdAt: backdatedAt ? Timestamp.fromDate(backdatedAt) : serverTimestamp(),
      });
      // Non-blocking stats recompute
      recomputeStatsCache(data.userId, data.type).catch((err) =>
        console.error('[Events] Stats recompute failed:', err)
      );
      return ref.id;
    } catch (err) {
      lastErr = err;
      const e = err as Error & { code?: string };
      // permission-denied will never succeed on retry — fail fast with a clear message
      if (e?.code === 'permission-denied') {
        console.error(
          '[Events] createEvent: permission-denied. ' +
          'Firestore rules may not be deployed. Run: firebase deploy --only firestore:rules'
        );
        throw err;
      }
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 600));
        console.warn('[Events] createEvent attempt 1 failed — retrying:', e?.message);
      }
    }
  }

  console.error('[Events] createEvent failed after retry:', lastErr);
  throw lastErr;
}

// ---------------------------------------------------------------------------
// recomputeStatsCache — derives and caches stats from events (single source of truth)
// ---------------------------------------------------------------------------

const inOrder = serialByKey();

/**
 * `trigger` is the event that was just stored. With it, only the part of the
 * cache that event can change is derived (lib/statsNarrow); without it, or
 * whenever the narrow path does not apply, everything is. Derivations for
 * one member run one after another, so the last always sees every event.
 */
export function recomputeStatsCache(userId: string, trigger?: EventType): Promise<StatsCache> {
  return inOrder(userId, trigger === 'MEAL_LOGGED' || trigger === 'WATER_LOGGED' ? trigger : trigger === 'WEIGHT_RECORDED' || trigger === 'MEASUREMENTS_RECORDED' ? 'none' : 'full',
    () => recomputeStatsNow(userId, trigger));
}

async function recomputeStatsNow(userId: string, trigger?: EventType): Promise<StatsCache> {
  // The narrow path. The profile comes from the local copy the app's live
  // listener keeps current: no read. Any doubt (no local copy, cache not
  // fully derived today, an error) falls through to the full derivation.
  try {
    const localDay = new Date().toLocaleDateString('sv-SE');
    const cachedStats = (await getDocFromCache(doc(db, 'users', userId))).data()?.statsCache as (StatsCache & { fullDate?: string }) | undefined;
    const plan = narrowPlan(trigger, cachedStats, localDay);
    if (plan.kind === 'skip') return cachedStats as StatsCache;
    if (plan.kind === 'sum') {
      const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
      // The same query the full derivation uses for this total (the index exists).
      const snap = await getDocs(query(collection(db, 'events'), where('userId', '==', userId), where('type', '==', plan.eventType), where('createdAt', '>=', Timestamp.fromDate(midnight)), orderBy('createdAt', 'desc')));
      // Midnight passed while reading: today's cache is no longer "today". Derive in full.
      if (new Date().toLocaleDateString('sv-SE') === localDay) {
        const total = sumPayload(snap.docs.map((d) => d.data().payload as Record<string, unknown> | undefined), plan.payloadField);
        await updateDoc(doc(db, 'users', userId), { [`statsCache.${plan.cacheField}`]: total, 'statsCache.lastUpdated': serverTimestamp() });
        return { ...(cachedStats as StatsCache), [plan.cacheField]: total };
      }
    }
  } catch { /* not in the local copy, or the narrow read failed: derive in full */ }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayTs = Timestamp.fromDate(today);

  // Helper: query events with client-side fallback when composite index is missing
  async function queryEvents(type: string, fromTs?: Timestamp) {
    const constraints = [
      where('userId', '==', userId),
      where('type', '==', type),
      ...(fromTs ? [where('createdAt', '>=', fromTs), orderBy('createdAt', 'desc')] : []),
    ];
    try {
      return await getDocs(query(collection(db, 'events'), ...constraints));
    } catch (err) {
      // Fallback: only userId filter (auto-indexed) + client-side filter/sort.
      // This reads the member's whole event history, so it is reported (once
      // per page load): it never fails, it only costs more every day.
      if (!scanReported) { scanReported = true; reportIssue(`Stats recompute fell back to a full scan of the member's events (type=${type})`, err); }
      const all = await getDocs(query(collection(db, 'events'), where('userId', '==', userId)));
      const filtered = all.docs.filter((d) => {
        if (d.data().type !== type) return false;
        if (fromTs) {
          const ts = d.data().createdAt as Timestamp | null;
          if (!ts || ts.toMillis() < fromTs.toMillis()) return false;
        }
        return true;
      });
      filtered.sort((a, b) => {
        const ta = (a.data().createdAt as Timestamp)?.toMillis() ?? 0;
        const tb = (b.data().createdAt as Timestamp)?.toMillis() ?? 0;
        return tb - ta;
      });
      return { docs: filtered };
    }
  }

  // Total workouts — all time
  // A count aggregate instead of downloading every workout ever logged.
  // This runs on EVERY event write (meal, water, weigh-in included), so the
  // old getDocs() was an O(N)-document read per write, growing with every
  // day the account was used — the "everything gets slower" complaint.
  // The aggregate needs the (userId, type) composite index, which exists;
  // if it is somehow unavailable, fall back to the old full read rather
  // than lose the stat.
  let totalWorkouts: number;
  try {
    const countSnap = await getCountFromServer(
      query(collection(db, 'events'), where('userId', '==', userId), where('type', '==', 'WORKOUT_COMPLETED'))
    );
    totalWorkouts = countSnap.data().count;
  } catch {
    const workoutSnap = await queryEvents('WORKOUT_COMPLETED');
    totalWorkouts = workoutSnap.docs.length;
  }

  // Calories logged today
  const mealSnap = await queryEvents('MEAL_LOGGED', todayTs);
  const caloriesToday = mealSnap.docs.reduce(
    (sum, d) => sum + (Number(((d.data().payload) as Record<string, unknown>).calories) || 0),
    0
  );

  // Water logged today (ml)
  const waterSnap = await queryEvents('WATER_LOGGED', todayTs);
  const waterToday = waterSnap.docs.reduce(
    (sum, d) => sum + (Number(((d.data().payload) as Record<string, unknown>).amountMl) || 0),
    0
  );

  // Streak — consecutive workout days ending today or yesterday
  const sixtyDaysAgo = new Date();
  sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);
  sixtyDaysAgo.setHours(0, 0, 0, 0);

  const dayKeys = async (since: Date) => {
    const snap = await queryEvents('WORKOUT_COMPLETED', Timestamp.fromDate(since));
    const set = new Set<string>();
    let oldest: Date | null = null;
    snap.docs.forEach((d) => {
      const ts = d.data().createdAt as Timestamp | undefined;
      if (ts?.toDate) {
        const dt = ts.toDate();
        set.add(`${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}`);
        if (!oldest || dt < oldest) oldest = dt;
      }
    });
    return { set, oldest: oldest as Date | null };
  };
  let { set: workoutDays, oldest } = await dayKeys(sixtyDaysAgo);
  // A streak counts training DAYS, so a 60-day window could never show more
  // than ~40 for someone training 4-5 days a week: the 60-, 100- and 180-day
  // streak achievements were unreachable. Read 60 days normally (cheap, and
  // enough for almost everyone); only when the streak runs right up to the
  // edge of that window read the full history it could extend into.
  if (oldest && (oldest as Date).getTime() - sixtyDaysAgo.getTime() <= (STREAK_REST_DAYS + 2) * 86_400_000) {
    const far = new Date();
    far.setDate(far.getDate() - STREAK_LOOKBACK_DAYS);
    far.setHours(0, 0, 0, 0);
    ({ set: workoutDays, oldest } = await dayKeys(far));
  }

  // Streak freeze — one grace day every 7 days that absorbs a single missed
  // day without breaking the streak. Re-grant is computed here (not on a
  // cron) so it self-heals on the next event regardless of when the user
  // comes back.
  const userSnap = await getDoc(doc(db, 'users', userId));
  const existingFreeze = userSnap.data()?.streakFreeze as
    | { available: boolean; lastGrantedAt: Timestamp | null; lastUsedAt?: Timestamp }
    | undefined;
  const now = Date.now();
  const lastGrantedMs = existingFreeze?.lastGrantedAt?.toMillis?.() ?? 0;
  const dueForRegrant = now - lastGrantedMs >= STREAK_FREEZE_GRANT_INTERVAL_MS;
  const freezeAvailable = !existingFreeze || existingFreeze.available || dueForRegrant;

  const { streak, freezeConsumed } = computeStreak(workoutDays, freezeAvailable);

  const statsCache: StatsCache = {
    totalWorkouts,
    caloriesToday,
    waterToday,
    streak,
    lastUpdated: serverTimestamp(),
    cacheDate: new Date().toLocaleDateString('sv-SE'),
    // Only this full derivation writes it: "everything in the cache was
    // derived on this day", which is what lets later events derive one part.
    fullDate: new Date().toLocaleDateString('sv-SE'),
  };

  await setDoc(doc(db, 'users', userId), {
    statsCache,
    streakFreeze: {
      available: freezeConsumed ? false : freezeAvailable,
      // Was only bumped when a fresh freeze was granted (dueForRegrant),
      // never when the CURRENT one was actually consumed — so a freeze used
      // partway through its 7-day window (e.g. 5 days after being granted)
      // regranted only 2 days later instead of a full 7 days after actual
      // use, letting freezes cluster instead of spacing out as intended.
      // Bumping it on consumption too makes the 7-day cadence measure from
      // whichever happened more recently: being granted, or being used.
      lastGrantedAt: (dueForRegrant || freezeConsumed) ? serverTimestamp() : (existingFreeze?.lastGrantedAt ?? serverTimestamp()),
      ...(freezeConsumed ? { lastUsedAt: serverTimestamp() } : {}),
    },
  }, { merge: true });

  return statsCache;
}

/**
 * Rest days that do not break a streak. Programs train 3-5 days a week, so
 * counting only back-to-back days made every rest day "put the flame out".
 * The streak counts TRAINING days; up to REST_DAYS missed days in a row are
 * fine; the freeze absorbs one more. Mirrored in lib/streakFlame.
 */
export const STREAK_REST_DAYS = 2;
/** How far back a streak can reach: comfortably past the 180-day achievement at 3 sessions a week. */
export const STREAK_LOOKBACK_DAYS = 500;

export function computeStreak(
  workoutDays: Set<string>,
  freezeAvailable: boolean,
  from: Date = new Date(),
): { streak: number; freezeConsumed: boolean } {
  const checkDate = new Date(from);
  checkDate.setHours(0, 0, 0, 0);
  // Today is still open: no session yet today is not a missed day.
  const todayKey = `${checkDate.getFullYear()}-${checkDate.getMonth()}-${checkDate.getDate()}`;
  if (!workoutDays.has(todayKey)) checkDate.setDate(checkDate.getDate() - 1);
  let streak = 0;
  let freezeConsumed = false;
  let missedRun = 0;
  for (let i = 0; i < STREAK_LOOKBACK_DAYS; i++) {
    const key = `${checkDate.getFullYear()}-${checkDate.getMonth()}-${checkDate.getDate()}`;
    if (workoutDays.has(key)) {
      streak++;
      missedRun = 0;
    } else {
      missedRun++;
      if (missedRun > STREAK_REST_DAYS) {
        if (freezeAvailable && !freezeConsumed && missedRun === STREAK_REST_DAYS + 1) {
          freezeConsumed = true;
        } else {
          break;
        }
      }
    }
    checkDate.setDate(checkDate.getDate() - 1);
  }
  // A freeze spent before any training day is found protects nothing.
  if (streak === 0) freezeConsumed = false;
  return { streak, freezeConsumed };
}
