/**
 * One shared health sync for the whole app session.
 *
 * Reading the phone's health data used to be started only by the card on
 * Home, so opening the app straight into a workout, Progress or Nutrition
 * read nothing that visit. The app shell now starts it too
 * (components/app/HealthAutoSync), and both go through here so they share
 * one clock and never run two reads at once.
 */
import type { User } from 'firebase/auth';
import { syncHealth, type HealthDaySummary } from '@/lib/native/health';
import { syncWindow, markBackfilled } from '@/lib/useHealthHistory';

/** The phone is re-read at most this often unless something forces it. */
export const HEALTH_RESYNC_MS = 2 * 60_000;

let lastSyncAt = 0;
let inflight: Promise<HealthDaySummary | null> | null = null;
let lastToday: HealthDaySummary | null = null;

export const healthLastSyncAt = (): number => lastSyncAt;
/** Makes the next check sync straight away (the app came back to the front, or the member pressed Sync). */
export const resetHealthSyncClock = (): void => { lastSyncAt = 0; };
/** Today's summary from the last sync this session, if any. */
export const healthLastToday = (): HealthDaySummary | null => lastToday;
export const healthSyncDue = (now = Date.now()): boolean => now - lastSyncAt > HEALTH_RESYNC_MS;

/**
 * Reads the phone and stores the summaries. A call made while one is already
 * running gets that same run's result. The first sync of each day reads 30
 * days back, so days missed while the app was closed are filled in.
 */
export function runHealthSync(user: User, deps: { sync?: typeof syncHealth; window?: () => number; mark?: () => void } = {}): Promise<HealthDaySummary | null> {
  if (inflight) return inflight;
  const sync = deps.sync ?? syncHealth, win = deps.window ?? syncWindow, mark = deps.mark ?? markBackfilled;
  inflight = (async () => {
    const n = win();
    const t = await sync(user, n);
    if (n > 3) mark();
    if (t) lastToday = t;
    lastSyncAt = Date.now();
    return t;
  })().finally(() => { inflight = null; });
  return inflight;
}
