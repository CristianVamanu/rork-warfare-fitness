/**
 * Database helpers shared by the coach routes. Server only.
 */
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { sendPushToUsers } from '@/lib/pushSend';
import { coachIdFor } from '@/lib/coachActions';

export async function ownerId(db: Firestore): Promise<string | null> {
  const cfg = (await db.collection('system').doc('config').get()).data();
  return (typeof cfg?.trainerId === 'string' && cfg.trainerId) || (typeof cfg?.adminUid === 'string' && cfg.adminUid) || null;
}

/** The member's coach: uid, name and photo. Null when the install has no owner recorded. */
export async function coachOf(db: Firestore, member: FirebaseFirestore.DocumentData): Promise<{ uid: string; name: string; photo: string | null } | null> {
  const assigned = typeof member.trainerId === 'string' && member.trainerId ? (await db.collection('users').doc(member.trainerId).get()).data() : undefined;
  const id = coachIdFor(member, assigned?.role, await ownerId(db));
  if (!id) return null;
  const c = id === member.trainerId && assigned ? assigned : (await db.collection('users').doc(id).get()).data();
  if (!c) return null;
  return { uid: id, name: String(c.displayName || 'Your coach').slice(0, 40), photo: typeof c.photoURL === 'string' ? c.photoURL : null };
}

/** The one chat between a staff account and a member, created if it does not exist yet. */
export async function chatBetween(db: Firestore, staffId: string, memberId: string, member: FirebaseFirestore.DocumentData): Promise<string> {
  const found = await db.collection('conversations').where('adminId', '==', staffId).where('userId', '==', memberId).limit(1).get();
  if (!found.empty) return found.docs[0].id;
  const ref = await db.collection('conversations').add({
    adminId: staffId, userId: memberId,
    userDisplayName: String(member.displayName || 'Member').slice(0, 60), userEmail: String(member.email || ''),
    lastMessage: '', lastMessageAt: FieldValue.serverTimestamp(), createdAt: FieldValue.serverTimestamp(),
    unreadByUser: false, unreadByAdmin: false,
  });
  return ref.id;
}

/** A bell notification plus a push, the same pair the app sends elsewhere. Never throws. */
export async function tell(db: Firestore, userId: string, n: { title: string; body: string; type: string; actionUrl?: string; actionLabel?: string }): Promise<void> {
  try {
    await db.collection('notifications').add({ userId, ...n, read: false, createdAt: Timestamp.now() });
    await sendPushToUsers(db, [userId], { title: n.title, body: n.body, url: n.actionUrl }).catch(() => {});
  } catch (err) {
    console.error('[coach] could not notify', userId, err);
  }
}
