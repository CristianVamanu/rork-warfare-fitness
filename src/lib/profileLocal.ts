/**
 * The signed-in member's own profile from the app's local copy, for values
 * that are only shown or attached as a label.
 *
 * AuthContext keeps a live listener on users/{uid} for the whole session, and
 * Firestore keeps what that listener receives in its local cache, updated the
 * moment the server changes. Reading that copy costs nothing; several helpers
 * were asking the server for the same document again, once per logged event.
 *
 * ONLY for display-only and labelling reads (the member's name on a post,
 * the trainer an event is filed under, nutrition goals on a screen). Anything
 * that reads a value in order to write a new one (XP, streak, program
 * position, purchases, a transaction) must keep reading the server.
 *
 * If the document is not in the local copy (first moments of a session, or
 * storage unavailable), the server is read exactly as before.
 */
import { doc, getDoc, getDocFromCache } from 'firebase/firestore';
import { db } from './firebase';

export async function ownProfileForDisplay(uid: string): Promise<Record<string, unknown> | undefined> {
  const ref = doc(db, 'users', uid);
  try {
    const cached = await getDocFromCache(ref);
    if (cached.exists()) return cached.data();
  } catch { /* not cached: ask the server */ }
  return (await getDoc(ref)).data();
}
