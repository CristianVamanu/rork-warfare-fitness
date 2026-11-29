export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * A member's own programs. Written here because firestore.rules lets only
 * admins write `programs`; this route checks the input and the owner.
 * POST   { id?, name, weeks, schedule }  create, or update one the caller owns
 * DELETE ?id=                            delete one the caller owns
 */
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { verifyAuthedNotTfaPending } from '@/lib/verifyAdmin';
import { rateLimit } from '@/lib/rateLimit';
import { cleanCustomProgram, customProgramDoc, MAX_CUSTOM_PROGRAMS } from '@/lib/customProgram';

/** A Firestore document id: anything else (a slash, say) would throw in .doc(). */
const DOC_ID = /^[A-Za-z0-9_-]{1,80}$/;

export async function POST(req: NextRequest) {
  const auth = await verifyAuthedNotTfaPending(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const app = getAdminApp();
  if (!app) return NextResponse.json({ error: 'Firebase Admin not configured' }, { status: 500 });
  const db = getAdminDb(app);
  const rl = await rateLimit({ scope: 'custom-program', key: auth.uid, windowMs: 60 * 60 * 1000, max: 30 });
  if (!rl.allowed) return NextResponse.json({ error: 'Too many changes. Try again later.' }, { status: 429 });

  const body = await req.json().catch(() => null) as { id?: unknown } | null;
  const { value, problems } = cleanCustomProgram(body);
  if (problems.length) return NextResponse.json({ error: problems[0], problems }, { status: 400 });
  const col = db.collection('programs');
  const doc = customProgramDoc(value, auth.uid);

  if (typeof body?.id === 'string' && body.id) {
    if (!DOC_ID.test(body.id)) return NextResponse.json({ error: 'Program not found' }, { status: 404 });
    const ref = col.doc(body.id);
    const cur = await ref.get();
    if (!cur.exists || cur.data()?.ownerId !== auth.uid || cur.data()?.visibility !== 'personal') return NextResponse.json({ error: 'Program not found' }, { status: 404 });
    await ref.set({ ...doc, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return NextResponse.json({ id: ref.id });
  }
  const mine = await col.where('ownerId', '==', auth.uid).count().get();
  if (mine.data().count >= MAX_CUSTOM_PROGRAMS) return NextResponse.json({ error: `You can keep up to ${MAX_CUSTOM_PROGRAMS} programs of your own. Delete one to make room.` }, { status: 400 });
  const ref = await col.add({ ...doc, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  return NextResponse.json({ id: ref.id });
}

export async function DELETE(req: NextRequest) {
  const auth = await verifyAuthedNotTfaPending(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const app = getAdminApp();
  if (!app) return NextResponse.json({ error: 'Firebase Admin not configured' }, { status: 500 });
  const db = getAdminDb(app);
  const id = new URL(req.url).searchParams.get('id') ?? '';
  if (!id) return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  if (!DOC_ID.test(id)) return NextResponse.json({ error: 'Program not found' }, { status: 404 });
  const ref = db.collection('programs').doc(id);
  const cur = await ref.get();
  if (!cur.exists || cur.data()?.ownerId !== auth.uid || cur.data()?.visibility !== 'personal') return NextResponse.json({ error: 'Program not found' }, { status: 404 });
  const user = (await db.collection('users').doc(auth.uid).get()).data();
  if (user?.activeProgram?.programId === id) return NextResponse.json({ error: 'This is your current program. Switch to another one first, then delete it.' }, { status: 400 });
  await ref.delete();
  return NextResponse.json({ ok: true });
}
