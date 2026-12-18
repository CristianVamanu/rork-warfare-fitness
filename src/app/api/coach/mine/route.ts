export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET: who the signed-in member's coach is, for the "Your coach" card.
 * A coach is shown only to a member with active 1:1 coaching or one a
 * trainer has been assigned to; everyone else gets { coach: null }.
 */
import { NextRequest, NextResponse } from 'next/server';
import { strengthAuth } from '@/lib/strength/apiAuth';
import { isStaffRole } from '@/lib/coachActions';
import { coachOf } from '@/lib/coachServer';

export async function GET(req: NextRequest) {
  const a = await strengthAuth(req);
  if ('res' in a) return a.res;
  const me = (await a.db.collection('users').doc(a.uid).get()).data();
  if (!me || isStaffRole(me.role)) return NextResponse.json({ coach: null, canMessage: false });
  const coaching = me.coaching?.status === 'active';
  const assigned = typeof me.trainerId === 'string' && !!me.trainerId && isStaffRole((await a.db.collection('users').doc(me.trainerId).get()).data()?.role);
  if (!coaching && !assigned) return NextResponse.json({ coach: null, canMessage: false });
  const coach = await coachOf(a.db, me);
  return NextResponse.json({ coach: coach ? { name: coach.name, photo: coach.photo } : null, canMessage: coaching && !!coach });
}
