export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET : a trainer's (or admin's) own clients with their strength ratings,
 * recent records and 30 / 90 day gains. Clients are found by users.trainerId
 * == the caller, so one trainer can never read another trainer's clients.
 */
import { NextRequest, NextResponse } from 'next/server';
import { strengthAuth, coachScope } from '@/lib/strength/apiAuth';
import { getStrengthConfig, readProfile } from '@/lib/strength/server';
import { rankIndex } from '@/lib/strength/engine';

export async function GET(req: NextRequest) {
  const a = await strengthAuth(req);
  if ('res' in a) return a.res;
  const scope = await coachScope(a.db, a.uid);
  if (scope.role !== 'trainer' && scope.role !== 'admin') return NextResponse.json({ error: 'Trainers only' }, { status: 403 });
  const cfg = await getStrengthConfig(a.db);
  const now = Date.now(), d30 = now - 30 * 86400000, d90 = now - 90 * 86400000;
  const clients = await Promise.all(scope.clients.slice(0, 200).map(async (c) => {
    const [p, ratings] = await Promise.all([readProfile(a.db, c.uid), a.db.collection('strengthRatings').where('uid', '==', c.uid).get()]);
    const lifts = ratings.docs.map((d) => d.data()).filter((r) => r.exerciseId !== 'overall' && r.best && cfg.exercises[r.exerciseId]).map((r) => {
      const hist = (r.history ?? []) as Array<{ at: number; score: number }>;
      const bestBefore = (t: number) => hist.filter((h) => h.at < t).reduce((m, h) => Math.max(m, h.score), 0);
      const b30 = bestBefore(d30), b90 = bestBefore(d90);
      return { exerciseId: r.exerciseId as string, score: r.best.score as number, rank: rankIndex(r.best.score, cfg.ranks), bestAt: r.best.at as number, e1rmKg: r.best.e1rmKg ?? null,
        gain30: b30 > 0 ? Math.max(0, r.best.score - b30) : null, gain90: b90 > 0 ? Math.max(0, r.best.score - b90) : null, recordIn30: r.best.at >= d30 && (r.count ?? 0) > 1 };
    });
    return { uid: c.uid, name: c.name, photo: c.photo, overall: p.overall, overallRank: p.overall ? rankIndex(p.overall, cfg.ranks) : null, lifts, lastRatedAt: lifts.reduce((m, l) => Math.max(m, l.bestAt), 0) || null };
  }));
  clients.sort((x, y) => (y.overall ?? -1) - (x.overall ?? -1) || Math.max(0, ...y.lifts.map((l) => l.score)) - Math.max(0, ...x.lifts.map((l) => l.score)));
  return NextResponse.json({ clients, lifts: Object.values(cfg.exercises).filter((m) => m.enabled).map((m) => ({ id: m.id, name: m.name })), ranks: cfg.ranks.map((r) => r.name) });
}
