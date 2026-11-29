export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET ?exercise=bench : the member's own rated workouts for one lift, oldest
 * first. One row per workout (its best set), exactly as stored: each keeps the
 * rating and the scoring version it was given at the time.
 */
import { NextRequest, NextResponse } from 'next/server';
import { strengthAuth } from '@/lib/strength/apiAuth';
import { getStrengthConfig } from '@/lib/strength/server';

export async function GET(req: NextRequest) {
  const a = await strengthAuth(req);
  if ('res' in a) return a.res;
  const exercise = new URL(req.url).searchParams.get('exercise') ?? '';
  const cfg = await getStrengthConfig(a.db);
  if (!cfg.exercises[exercise]) return NextResponse.json({ error: 'Unknown exercise' }, { status: 400 });
  const snap = await a.db.collection('strengthSets').where('uid', '==', a.uid).where('exerciseId', '==', exercise).limit(4000).get();
  const byEvent = new Map<string, FirebaseFirestore.DocumentData>();
  for (const d of snap.docs) {
    const s = d.data();
    if (s.held) continue;
    const cur = byEvent.get(s.eventId);
    if (!cur || s.score > cur.score) byEvent.set(s.eventId, s);
  }
  const rows = [...byEvent.values()].sort((x, y) => x.at - y.at).map((s) => ({ at: s.at, score: s.score, e1rmKg: s.e1rmKg ?? null, bodyweightKg: s.bodyweightKg ?? null, weightKg: s.weightKg, reps: s.reps, rir: s.rir ?? null, version: s.version ?? 1 }));
  return NextResponse.json({ rows });
}
