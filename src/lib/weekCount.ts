/**
 * Workouts trained since Monday 00:00 (local), remembered on this device so
 * Home can show the right number on the first paint instead of a different
 * metric while the history loads (it used to show the programme position,
 * e.g. 2, then correct itself to the real 1).
 */
export function mondayKey(now = new Date()): string {
  const m = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  return `${m.getFullYear()}-${m.getMonth() + 1}-${m.getDate()}`;
}
const key = (uid: string) => `wf:week:${uid}:${mondayKey()}`;

export function readWeekCount(uid: string): number | null {
  try { const v = localStorage.getItem(key(uid)); return v === null ? null : Math.max(0, parseInt(v, 10) || 0); } catch { return null; }
}
export function writeWeekCount(uid: string, n: number): void {
  try { localStorage.setItem(key(uid), String(Math.max(0, n))); } catch { /* storage off */ }
}
/** A workout was just saved: count it now, before the server list catches up. */
export function bumpWeekCount(uid: string): void {
  const cur = readWeekCount(uid);
  if (cur !== null) writeWeekCount(uid, cur + 1);
}
