export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Rates the ranked lifts in a workout the member just saved. The browser
 * sends the sets; bodyweight, sex and the scoring config are read here, and
 * the rating is computed here: a score sent by the browser is never used.
 * Idempotent per eventId, so the offline outbox can retry safely.
 */
import { NextRequest, NextResponse } from 'next/server';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { verifyAuthedNotTfaPending } from '@/lib/verifyAdmin';
import { rateLimit } from '@/lib/rateLimit';
import { scoreWorkout } from '@/lib/strength/server';

export async function POST(req: NextRequest) {
  const auth = await verifyAuthedNotTfaPending(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const app = getAdminApp();
  if (!app) return NextResponse.json({ error: 'Firebase Admin not configured' }, { status: 500 });
  const db = getAdminDb(app);

  const body = await req.json().catch(() => null) as { eventId?: unknown; exercises?: unknown; unit?: unknown; finishedAt?: unknown } | null;
  const eventId = typeof body?.eventId === 'string' && /^[A-Za-z0-9_-]{6,80}$/.test(body.eventId) ? body.eventId : null;
  if (!eventId || !Array.isArray(body?.exercises)) return NextResponse.json({ error: 'Bad request' }, { status: 400 });

  // A quick "Log a lift" is one save each, so the cap leaves room for a full
  // session logged lift by lift while still stopping a script.
  const rl = await rateLimit({ scope: 'strength-score', key: auth.uid, windowMs: 60 * 60 * 1000, max: 60 });
  if (!rl.allowed) return NextResponse.json({ error: 'Too many workouts scored. Try again later.' }, { status: 429 });

  // If the workout event already landed, it must belong to the caller.
  const ev = await db.collection('events').doc(eventId).get().catch(() => null);
  if (ev?.exists && ev.data()?.userId !== auth.uid) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  try {
    const result = await scoreWorkout(db, auth.uid, {
      eventId, exercises: body!.exercises as never, unit: body?.unit === 'lbs' ? 'lbs' : 'kg',
      finishedAt: typeof body?.finishedAt === 'number' ? body.finishedAt : undefined,
    });
    return NextResponse.json(result);
  } catch (err) {
    if ((err as Error).message === 'forbidden') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    console.error('[strength/score]', err);
    return NextResponse.json({ error: 'Could not rate this workout' }, { status: 500 });
  }
}
