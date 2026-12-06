/**
 * One copy of an account's stored health days for the whole app session,
 * shared by every screen that shows them.
 *
 * Each screen used to keep its own copy per day count (Home 15, the watch
 * card 30, Body 30, the session 15), and the watch card re-read all 30 from
 * the server after every sync. Now:
 *  - one copy per account, holding the longest window any screen asked for;
 *  - after a sync the days the server just confirmed are merged in here, the
 *    same way the server merges them, so nothing has to be read back;
 *  - a server read happens when there is no copy, when a screen needs a
 *    longer window, when the copy is older than HISTORY_FRESH_MS (another
 *    device may have synced), and on a manual Sync.
 */
import { lastDays, type DayMap } from '@/lib/healthTrends';
import { dropAndroidHeart } from '@/lib/healthHeart';
import type { HealthDaySummary } from '@/lib/native/health';

export const HISTORY_FRESH_MS = 10 * 60_000;
const OVERLAY_MS = 60_000;

interface Entry { uid: string; n: number; days: DayMap; at: number }
let entry: Entry | null = null;
/** Days confirmed by a sync recently: re-applied over a server read that began before them. */
let overlay: { uid: string; day: HealthDaySummary; at: number }[] = [];
const subs = new Set<() => void>();
const notify = () => { for (const f of [...subs]) f(); };

export function subscribeHistory(fn: () => void): () => void { subs.add(fn); return () => { subs.delete(fn); }; }

/** The server's merge: fields the phone had no value for keep what was stored. */
function mergeDay(existing: HealthDaySummary | undefined, synced: HealthDaySummary): HealthDaySummary {
  const defined = Object.fromEntries(Object.entries(synced).filter(([, v]) => v !== undefined && v !== null));
  return dropAndroidHeart({ ...(existing ?? {}), ...defined } as HealthDaySummary);
}

/** The copy for this account if it covers `n` days, and whether it is still fresh. */
export function peekHistory(uid: string, n: number, now = Date.now()): { days: DayMap; fresh: boolean; n: number } | null {
  if (!entry || entry.uid !== uid || entry.n < n) return null;
  return { days: entry.days, fresh: now - entry.at < HISTORY_FRESH_MS, n: entry.n };
}

/** The longest window held for this account (0 if none). */
export const heldWindow = (uid: string): number => (entry && entry.uid === uid ? entry.n : 0);

/** Stores a server read. `startedAt` is when the read began: syncs confirmed since then are re-applied. */
export function putHistory(uid: string, n: number, days: DayMap, startedAt: number, now = Date.now()): void {
  const next: DayMap = new Map(days);
  overlay = overlay.filter((o) => now - o.at < OVERLAY_MS);
  // Only this account's own syncs: another account's days never reach this copy.
  for (const o of overlay) if (o.uid === uid && o.at >= startedAt) next.set(o.day.date, mergeDay(next.get(o.day.date), o.day));
  entry = { uid, n, days: next, at: now };
  notify();
}

/**
 * Merges days the server has just confirmed. Does nothing when there is no
 * copy for this account yet: the first read will bring them from the server.
 */
export function mergeSynced(uid: string, synced: HealthDaySummary[], now = Date.now()): boolean {
  if (!synced.length) return false;
  if (!entry || entry.uid !== uid) {
    // Still remembered briefly, in case this account's first read is in flight.
    overlay = [...overlay.filter((o) => now - o.at < OVERLAY_MS), ...synced.map((day) => ({ uid, day, at: now }))];
    return false;
  }
  const window = new Set(lastDays(entry.n, new Date(now)));
  const next: DayMap = new Map(entry.days);
  let changed = false;
  for (const day of synced) {
    if (!window.has(day.date) && !next.has(day.date)) continue;
    next.set(day.date, mergeDay(next.get(day.date), day));
    changed = true;
  }
  overlay = [...overlay.filter((o) => now - o.at < OVERLAY_MS), ...synced.map((day) => ({ uid, day, at: now }))];
  if (!changed) return false;
  entry = { ...entry, days: next };
  notify();
  return true;
}

/** Sign-out, account switch, tests. */
export function clearHistory(): void { entry = null; overlay = []; notify(); }
