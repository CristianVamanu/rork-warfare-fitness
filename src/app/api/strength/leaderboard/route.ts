export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * One page of a strength leaderboard.
 *   ?exercise=bench|...|overall  &sex=male|female  &country=GB  &band=70-80  &after=<cursor>
 * Rows are ratings (bodyweight and sex adjusted), never raw weights, and only
 * members who chose to appear are listed.
 */
import { NextRequest, NextResponse } from 'next/server';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { verifyAuthedNotTfaPending } from '@/lib/verifyAdmin';
import { getStrengthConfig, readBoard, boardPosition } from '@/lib/strength/server';
import { rankIndex } from '@/lib/strength/engine';

export async function GET(req: NextRequest) {
  const auth = await verifyAuthedNotTfaPending(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const app = getAdminApp();
  if (!app) return NextResponse.json({ error: 'Firebase Admin not configured' }, { status: 500 });
  const db = getAdminDb(app);
  const q = new URL(req.url).searchParams;
  const cfg = await getStrengthConfig(db);
  const exercise = q.get('exercise') ?? 'overall';
  if (exercise !== 'overall' && !cfg.exercises[exercise]) return NextResponse.json({ error: 'Unknown exercise' }, { status: 400 });
  const parts: string[] = [];
  const sex = q.get('sex'), country = q.get('country'), band = q.get('band');
  if (sex === 'male' || sex === 'female') parts.push(`s:${sex}`);
  if (country && /^[A-Z]{2}$/.test(country)) parts.push(`c:${country}`);
  if (band && /^[u0-9+-]{2,8}$/.test(band)) parts.push(`b:${band}`);
  const facet = parts.length ? parts.join('|') : 'all';
  const after = q.get('after') ?? undefined;
  const [page, me] = await Promise.all([readBoard(db, exercise, facet, 25, after && /^[A-Za-z0-9]{1,128}:\d{1,7}$/.test(after) ? after : undefined), after ? null : boardPosition(db, exercise, facet, auth.uid)]);
  return NextResponse.json({ rows: page.rows.map((r) => ({ ...r, rank: rankIndex(r.score, cfg.ranks), me: r.uid === auth.uid })), next: page.next, me });
}
