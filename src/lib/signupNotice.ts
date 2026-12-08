import { Timestamp, type Firestore } from 'firebase-admin/firestore';

/** The text of the admin's "someone signed up" notification. */
export function signupNoticeText(user: { displayName?: unknown; email?: unknown }): { title: string; body: string } {
  const name = typeof user.displayName === 'string' && user.displayName.trim() ? user.displayName.trim().slice(0, 60) : 'Someone';
  const email = typeof user.email === 'string' && user.email ? ` (${user.email.slice(0, 120)})` : '';
  return { title: 'New sign-up', body: `${name}${email} just created an account.` };
}

/**
 * One in-app notification per admin when a member signs up. The document id
 * is fixed per (new member, admin), so the welcome route being called twice
 * cannot notify twice. A notification is readable only by its recipient
 * (firestore.rules), so members never see these. Returns how many were written.
 */
export async function notifyAdminsOfSignup(db: Firestore, uid: string, user: { displayName?: unknown; email?: unknown; role?: unknown }): Promise<number> {
  if (user.role === 'admin') return 0;
  const admins = await db.collection('users').where('role', '==', 'admin').limit(10).get();
  const { title, body } = signupNoticeText(user);
  let written = 0;
  for (const a of admins.docs) {
    try {
      await db.collection('notifications').doc(`signup_${uid}_${a.id}`).create({
        userId: a.id, trainerId: null, title, body, type: 'admin_signup', actionUrl: '/admin', actionLabel: 'Open admin', read: false, createdAt: Timestamp.now(),
      });
      written++;
    } catch { /* already notified for this member */ }
  }
  return written;
}
