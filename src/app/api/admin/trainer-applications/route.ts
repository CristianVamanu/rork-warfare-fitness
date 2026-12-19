export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Admin only. Applications to join the coaching team.
 * GET  : every application, newest first.
 * POST : { id, decision: 'approve' | 'reject', reason? }
 *        Approving makes the account a trainer, exactly as the "Make Trainer"
 *        button does, and records the decision. The applicant is told either way.
 */
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { verifyAdmin } from '@/lib/verifyAdmin';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { tell } from '@/lib/coachServer';

export async function GET(req: NextRequest) {
  const check = await verifyAdmin(req);
  if ('error' in check) return NextResponse.json({ error: check.error }, { status: check.status });
  const app = getAdminApp();
  if (!app) return NextResponse.json({ error: 'Firebase Admin not configured' }, { status: 500 });
  const snap = await getAdminDb(app).collection('trainerApplications').limit(300).get();
  const ms = (v: unknown) => (v instanceof Timestamp ? v.toMillis() : 0);
  const applications = snap.docs.map((d) => { const x = d.data(); return { id: d.id, userName: String(x.userName ?? ''), userEmail: String(x.userEmail ?? ''), experience: String(x.experience ?? ''), qualifications: String(x.qualifications ?? ''), specialties: String(x.specialties ?? ''), why: String(x.why ?? ''), link: typeof x.link === 'string' ? x.link : null, status: String(x.status ?? 'pending'), rejectionReason: typeof x.rejectionReason === 'string' ? x.rejectionReason : null, createdAt: ms(x.createdAt) }; })
    .sort((p, q) => q.createdAt - p.createdAt);
  return NextResponse.json({ applications });
}

export async function POST(req: NextRequest) {
  const check = await verifyAdmin(req);
  if ('error' in check) return NextResponse.json({ error: check.error }, { status: check.status });
  const app = getAdminApp();
  if (!app) return NextResponse.json({ error: 'Firebase Admin not configured' }, { status: 500 });
  const db = getAdminDb(app);
  const body = (await req.json().catch(() => ({}))) as { id?: unknown; decision?: unknown; reason?: unknown };
  if (typeof body.id !== 'string' || (body.decision !== 'approve' && body.decision !== 'reject')) return NextResponse.json({ error: 'id and decision are required' }, { status: 400 });
  const ref = db.collection('trainerApplications').doc(body.id);
  const cur = (await ref.get()).data();
  if (!cur) return NextResponse.json({ error: 'Application not found' }, { status: 404 });
  if (cur.status !== 'pending') return NextResponse.json({ error: 'This application has already been decided.' }, { status: 409 });
  const userRef = db.collection('users').doc(body.id);
  const u = (await userRef.get()).data();
  if (!u) return NextResponse.json({ error: 'That account no longer exists.' }, { status: 404 });

  if (body.decision === 'approve') {
    // An admin stays an admin; anyone else becomes a trainer. Only the role changes, as with the button in Users.
    if (u.role !== 'admin') await userRef.update({ role: 'trainer' });
    await ref.update({ status: 'approved', reviewedBy: check.uid, reviewedAt: FieldValue.serverTimestamp() });
    await tell(db, body.id, { title: 'You are on the coaching team', body: 'Your application was approved. Open the Coach tab to see your clients as they are assigned to you.', type: 'manual', actionUrl: '/coach', actionLabel: 'Open Coach' });
  } else {
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) : '';
    await ref.update({ status: 'rejected', reviewedBy: check.uid, reviewedAt: FieldValue.serverTimestamp(), ...(reason ? { rejectionReason: reason } : {}) });
    await tell(db, body.id, { title: 'Your coach application', body: reason ? `Thanks for applying. We are not taking you on as a coach right now: ${reason}` : 'Thanks for applying. We are not taking you on as a coach right now. You are welcome to apply again later.', type: 'manual' });
  }
  return NextResponse.json({ ok: true });
}
