export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST: opens the chat between a coach and a client, creating it if needed.
 *
 * Two callers. A trainer or the admin names a client ({ clientId }) and gets
 * their chat with that member; a trainer only for members assigned to them.
 * A member with active 1:1 coaching sends nothing and gets the chat with
 * their coach, which is what lets a paying client write first.
 * The chat itself is the same conversation record staff chats already use.
 */
import { NextRequest, NextResponse } from 'next/server';
import { strengthAuth } from '@/lib/strength/apiAuth';
import { isStaffRole, mayCoach } from '@/lib/coachActions';
import { chatBetween, coachOf } from '@/lib/coachServer';

export async function POST(req: NextRequest) {
  const a = await strengthAuth(req);
  if ('res' in a) return a.res;
  const body = (await req.json().catch(() => ({}))) as { clientId?: unknown };
  const me = (await a.db.collection('users').doc(a.uid).get()).data();
  if (!me) return NextResponse.json({ error: 'Account not found' }, { status: 404 });

  if (isStaffRole(me.role)) {
    const clientId = typeof body.clientId === 'string' ? body.clientId : '';
    if (!clientId) return NextResponse.json({ error: 'clientId required' }, { status: 400 });
    const client = (await a.db.collection('users').doc(clientId).get()).data();
    if (!mayCoach(me.role, a.uid, client)) return NextResponse.json({ error: 'This member is not one of your clients.' }, { status: 403 });
    return NextResponse.json({ conversationId: await chatBetween(a.db, a.uid, clientId, client!) });
  }

  if (me.coaching?.status !== 'active') return NextResponse.json({ error: 'Messaging your coach is part of 1:1 coaching.' }, { status: 403 });
  const coach = await coachOf(a.db, me);
  if (!coach) return NextResponse.json({ error: 'No coach is set up yet.' }, { status: 409 });
  return NextResponse.json({ conversationId: await chatBetween(a.db, coach.uid, a.uid, me) });
}
