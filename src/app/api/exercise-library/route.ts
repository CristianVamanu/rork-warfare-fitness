export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET: the exercise library, for any signed-in member.
 *
 * Every workout session, ranked lift page and the Workout Builder used to read
 * the whole library from the database themselves, each time, so the cost grew
 * with every workout started. The library changes when staff add or edit an
 * exercise, a few times a week at most. This reads it once and holds it in
 * memory for five minutes per server process, so the database cost no longer
 * depends on how many members train.
 *
 * Staff screens that edit the library keep reading it directly, so an edit
 * shows at once for the person who made it; members see it within five
 * minutes. Same access as the database rule: any signed-in account.
 */
import { NextRequest, NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { verifyAuthed } from '@/lib/verifyAdmin';
import { staleCache } from '@/lib/staleCache';
import { with3D, type LibraryItem } from '@/lib/demo3d/find';

const load = staleCache(async () => {
  const app = getAdminApp();
  if (!app) throw new Error('Firebase Admin not configured');
  const snap = await getAdminDb(app).collection('exerciseLibrary').orderBy('name', 'asc').get();
  return with3D(snap.docs.map((d) => {
    const data = d.data() as Record<string, unknown>;
    for (const [k, v] of Object.entries(data)) if (v instanceof Timestamp) data[k] = { seconds: v.seconds, nanoseconds: v.nanoseconds };
    return { id: d.id, ...data } as LibraryItem;
  }));
}, { ttlMs: 5 * 60_000, errorTtlMs: 15_000 });

export async function GET(req: NextRequest) {
  const check = await verifyAuthed(req);
  if ('error' in check) return NextResponse.json({ error: check.error }, { status: check.status });
  const videos = await load();
  // null: the read failed and there is no earlier copy. The app then reads the library itself.
  if (!videos) return NextResponse.json({ error: 'Could not load the exercise library' }, { status: 500 });
  return NextResponse.json({ videos }, { headers: { 'Cache-Control': 'private, max-age=300' } });
}
