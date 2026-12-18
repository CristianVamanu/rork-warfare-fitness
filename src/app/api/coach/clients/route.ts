export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET : the coach dashboard. A trainer gets the members assigned to them
 * (users.trainerId == caller), never another trainer's. An admin gets every
 * member, since the owner of an install coaches or oversees all of them.
 * Read-only: nothing here writes.
 */
import { NextRequest, NextResponse } from 'next/server';
import { Timestamp, type DocumentData } from 'firebase-admin/firestore';
import { strengthAuth } from '@/lib/strength/apiAuth';
import { summariseClient, sortRows, teamTotals, type CoachClient } from '@/lib/coachDashboard';

const ms = (v: unknown): number | null => (v instanceof Timestamp ? v.toMillis() : typeof v === 'number' ? v : null);
const MAX_CLIENTS = 200;

export async function GET(req: NextRequest) {
  const a = await strengthAuth(req);
  if ('res' in a) return a.res;
  const me = (await a.db.collection('users').doc(a.uid).get()).data();
  const role = String(me?.role ?? 'user');
  if (role !== 'trainer' && role !== 'admin') return NextResponse.json({ error: 'Trainers only' }, { status: 403 });

  const users = a.db.collection('users');
  const snap = role === 'admin' ? await users.limit(MAX_CLIENTS + 50).get() : await users.where('trainerId', '==', a.uid).limit(MAX_CLIENTS).get();
  const docs = snap.docs.filter((d) => d.id !== a.uid && (d.data().role ?? 'user') === 'user').slice(0, MAX_CLIENTS);
  const now = Date.now(), since = Timestamp.fromMillis(now - 30 * 86400000);

  const clients: CoachClient[] = await Promise.all(docs.map(async (d) => {
    const u: DocumentData = d.data();
    const [workouts, tests] = await Promise.all([
      a.db.collection('events').where('userId', '==', d.id).where('type', '==', 'WORKOUT_COMPLETED').where('createdAt', '>=', since).get(),
      a.db.collection('ptTestResults').where('userId', '==', d.id).limit(50).get(),
    ]);
    const latest = tests.docs.map((t) => t.data()).sort((x, y) => (ms(y.createdAt) ?? 0) - (ms(x.createdAt) ?? 0))[0];
    const ap = u.activeProgram;
    return {
      uid: d.id, name: String(u.displayName || 'Member').slice(0, 40), photo: typeof u.photoURL === 'string' ? u.photoURL : null,
      lastActiveAt: ms(u.lastActive), streak: Number(u.statsCache?.streak) || 0,
      workoutsAt: workouts.docs.map((w) => ms(w.data().createdAt)).filter((t): t is number => t !== null),
      totalWorkouts: Number(u.statsCache?.totalWorkouts) || 0,
      program: ap?.programName ? { name: String(ap.programName).slice(0, 60), done: Number(ap.completedWorkouts) || 0, total: Number(ap.totalWorkouts) || 0 } : null,
      weightKg: typeof u.currentWeightKg === 'number' ? u.currentWeightKg : null,
      coaching: u.coaching?.status === 'active',
      ptTest: latest ? { totalScore: Number(latest.totalScore) || 0, tier: String(latest.tier ?? ''), pushups: Number(latest.pushups) || 0, situps: Number(latest.situps) || 0, runMinutes: Number(latest.runMinutes) || 0, at: ms(latest.createdAt) } : null,
    };
  }));

  const rows = sortRows(clients.map((c) => summariseClient(c, now)));
  return NextResponse.json({ role, totals: teamTotals(rows), clients: rows, capped: docs.length >= MAX_CLIENTS });
}
