'use client';

// The stored watch days for a longer stretch than the shared 30-day copy
// (lib/useHealthHistory) holds: the Progress trends score each point from the
// four weeks before it, so a 30-day chart needs 58 days of watch workouts.
// Kept apart from the shared copy on purpose, so Home never re-reads a year.
import { getIdToken } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { lastDays } from '@/lib/healthTrends';
import type { HealthDaySummary } from '@/lib/native/health';

const CHUNK = 62; // the most /api/health/days answers in one request
const held = new Map<string, { n: number; days: HealthDaySummary[]; at: number }>();
const FRESH_MS = 10 * 60_000;

/** The last `n` stored days for this member (only days that exist). Empty on any failure. */
const running = new Map<string, { n: number; p: Promise<HealthDaySummary[]> }>();
export async function fetchHealthDays(uid: string, n: number): Promise<HealthDaySummary[]> {
  const hit = held.get(uid);
  if (hit && hit.n >= n && Date.now() - hit.at < FRESH_MS) return hit.days;
  // Two parts of one screen ask together: the second waits for the first.
  const going = running.get(uid);
  if (going && going.n >= n) return going.p;
  const p = load(uid, n).finally(() => { if (running.get(uid)?.p === p) running.delete(uid); });
  running.set(uid, { n, p });
  return p;
}
async function load(uid: string, n: number): Promise<HealthDaySummary[]> {
  const hit = held.get(uid);
  try {
    const user = auth.currentUser;
    if (!user || user.uid !== uid) return [];
    const token = await getIdToken(user);
    const dates = lastDays(n), out: HealthDaySummary[] = [];
    for (let i = 0; i < dates.length; i += CHUNK) {
      const res = await fetch(`/api/health/days?dates=${dates.slice(i, i + CHUNK).join(',')}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) return hit?.days ?? [];
      out.push(...((await res.json()) as { days: HealthDaySummary[] }).days.filter((d) => d?.date));
    }
    held.set(uid, { n, days: out, at: Date.now() });
    return out;
  } catch { return hit?.days ?? []; }
}
