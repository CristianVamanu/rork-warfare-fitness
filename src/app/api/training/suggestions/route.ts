export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST { exercises: [{ name, targetReps }], recovery? } : today's weight
 * suggestion for each lift, for the signed-in member.
 *
 * The session screen works these out in the browser with the same code
 * (lib/progression), so it stays instant and works offline. This endpoint
 * exists so anything that is not that screen (a watch app, a coach view,
 * a notification) gets the identical answer instead of its own copy of the
 * rules. Nothing is stored: suggestions are derived from the workout log.
 */
import { NextRequest, NextResponse } from 'next/server';
import { strengthAuth } from '@/lib/strength/apiAuth';
import { exerciseHistory } from '@/lib/exerciseHistory';
import { suggestFromHistory, memberStep } from '@/lib/progression';

const MAX_EXERCISES = 30;

export async function POST(req: NextRequest) {
  const a = await strengthAuth(req);
  if ('res' in a) return a.res;

  const body = (await req.json().catch(() => null)) as { exercises?: unknown; recovery?: unknown } | null;
  const asked = Array.isArray(body?.exercises) ? body!.exercises.slice(0, MAX_EXERCISES) : null;
  if (!asked || asked.length === 0) return NextResponse.json({ error: 'exercises is required' }, { status: 400 });

  const [userSnap, eventsSnap] = await Promise.all([
    a.db.collection('users').doc(a.uid).get(),
    // Same window the app reads: the member's 30 newest workouts.
    a.db.collection('events').where('userId', '==', a.uid).where('type', '==', 'WORKOUT_COMPLETED').orderBy('createdAt', 'desc').limit(30).get(),
  ]);
  const user = userSnap.data() ?? {};
  const unit = user.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const step = memberStep(user.weightStep, unit);
  const workouts = eventsSnap.docs.map((d) => ({ completedAt: d.data().createdAt, exercises: d.data().payload?.exercises ?? [] }));

  const suggestions = asked.map((raw) => {
    const e = (raw ?? {}) as { name?: unknown; targetReps?: unknown };
    const name = String(e.name ?? '').slice(0, 120);
    const targetReps = Number(e.targetReps);
    const suggestion = name && targetReps > 0
      ? suggestFromHistory(name, targetReps, exerciseHistory(workouts, name, 6), unit, { recovery: body?.recovery === true, step })
      : null;
    return { name, suggestion };
  });
  return NextResponse.json({ unit, suggestions });
}
