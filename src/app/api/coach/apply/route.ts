export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Applying to coach here.
 * GET  : the caller's own application, if any ({ application: null } otherwise).
 * POST : send one. One per account, kept under the account's own id; a
 *        member turned down before may send a new one, which replaces it.
 * The admin is told. Nothing changes on the account until the admin approves.
 */
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { strengthAuth } from '@/lib/strength/apiAuth';
import { cleanTrainerApplication, mayApply, type TrainerApplicationStatus } from '@/lib/trainerApplication';
import { ownerId, tell } from '@/lib/coachServer';

export async function GET(req: NextRequest) {
  const a = await strengthAuth(req);
  if ('res' in a) return a.res;
  const [d, me] = await Promise.all([a.db.collection('trainerApplications').doc(a.uid).get(), a.db.collection('users').doc(a.uid).get()]);
  const x = d.data();
  return NextResponse.json({ role: String(me.data()?.role ?? 'user'), application: x ? { status: x.status, rejectionReason: x.rejectionReason ?? null } : null });
}

export async function POST(req: NextRequest) {
  const a = await strengthAuth(req);
  if ('res' in a) return a.res;
  const input = cleanTrainerApplication((await req.json().catch(() => ({}))) as Record<string, unknown>);
  if (typeof input === 'string') return NextResponse.json({ error: input }, { status: 400 });
  const me = (await a.db.collection('users').doc(a.uid).get()).data();
  if (!me) return NextResponse.json({ error: 'Account not found' }, { status: 404 });
  const ref = a.db.collection('trainerApplications').doc(a.uid);
  const allowed = mayApply(me.role, ((await ref.get()).data()?.status as TrainerApplicationStatus | undefined) ?? null);
  if (allowed !== true) return NextResponse.json({ error: allowed }, { status: 409 });
  const name = String(me.displayName || 'A member').slice(0, 60);
  await ref.set({ userId: a.uid, userName: name, userEmail: String(me.email || ''), ...input, status: 'pending', createdAt: FieldValue.serverTimestamp() });
  const owner = await ownerId(a.db);
  if (owner && owner !== a.uid) await tell(a.db, owner, { title: 'New coach application', body: `${name} has applied to coach. Review it in Admin, Coaching.`, type: 'manual', actionUrl: '/admin?tab=coaching', actionLabel: 'Review' });
  return NextResponse.json({ ok: true });
}
