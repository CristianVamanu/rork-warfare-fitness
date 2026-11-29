import { NextRequest, NextResponse } from 'next/server';
import type { Firestore } from 'firebase-admin/firestore';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { verifyAuthedNotTfaPending } from '@/lib/verifyAdmin';

/** Signed-in caller plus the admin database, or the error response to return. */
export async function strengthAuth(req: NextRequest): Promise<{ uid: string; db: Firestore } | { res: NextResponse }> {
  const auth = await verifyAuthedNotTfaPending(req);
  if ('error' in auth) return { res: NextResponse.json({ error: auth.error }, { status: auth.status }) };
  const app = getAdminApp();
  if (!app) return { res: NextResponse.json({ error: 'Firebase Admin not configured' }, { status: 500 }) };
  return { uid: auth.uid, db: getAdminDb(app) };
}

/** The caller's role, and the uids of the clients they coach (trainers and admins only). */
export async function coachScope(db: Firestore, uid: string): Promise<{ role: string; clients: Array<{ uid: string; name: string; photo: string | null }> }> {
  const role = String((await db.collection('users').doc(uid).get()).data()?.role ?? 'user');
  if (role !== 'trainer' && role !== 'admin') return { role, clients: [] };
  // Only members whose trainerId is this coach: never another trainer's clients.
  const snap = await db.collection('users').where('trainerId', '==', uid).limit(500).get();
  return { role, clients: snap.docs.map((d) => ({ uid: d.id, name: String(d.data().displayName || 'Member').slice(0, 40), photo: typeof d.data().photoURL === 'string' ? d.data().photoURL : null })) };
}
