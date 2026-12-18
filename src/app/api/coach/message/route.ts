export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST: a trainer's message to a client, in a chat that trainer owns.
 *
 * The admin writes messages straight from the app. A trainer goes through
 * here because the database rules accept a "from staff" message only from
 * the admin account; this route checks the trainer owns the chat and writes
 * the same two records the app writes: the message, and the chat's last line
 * and unread flag.
 */
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { strengthAuth } from '@/lib/strength/apiAuth';
import { cleanMessage, isStaffRole } from '@/lib/coachActions';

export async function POST(req: NextRequest) {
  const a = await strengthAuth(req);
  if ('res' in a) return a.res;
  const body = (await req.json().catch(() => ({}))) as { conversationId?: unknown; text?: unknown };
  const text = cleanMessage(body.text);
  if (typeof body.conversationId !== 'string' || !text) return NextResponse.json({ error: 'A message of up to 2,000 characters is required' }, { status: 400 });
  const me = (await a.db.collection('users').doc(a.uid).get()).data();
  if (!isStaffRole(me?.role)) return NextResponse.json({ error: 'Staff only' }, { status: 403 });
  const ref = a.db.collection('conversations').doc(body.conversationId);
  const conv = (await ref.get()).data();
  if (!conv || conv.adminId !== a.uid) return NextResponse.json({ error: 'This is not your conversation.' }, { status: 403 });
  await ref.collection('messages').add({ senderId: a.uid, senderName: String(me?.displayName || 'Coach').slice(0, 60), content: text, isFromAdmin: true, createdAt: FieldValue.serverTimestamp() });
  await ref.update({ lastMessage: text, lastMessageAt: FieldValue.serverTimestamp(), unreadByUser: true });
  return NextResponse.json({ ok: true });
}
