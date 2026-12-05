export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { verifyAuthedNotTfaPending } from '@/lib/verifyAdmin';
import { rateLimit } from '@/lib/rateLimit';
import { verifyFeatureAccess } from '@/lib/verifyFeatureAccess';
import { parseResultValue, resultLine } from '@/lib/challengeResult';
import { cleanMediaList, isOpen, payFinish, postResultCard } from '@/lib/challengesServer';
import type { ChallengeResultType } from '@/types';

/**
 * A member sends their result for a one-off challenge.
 *
 * One request does the whole thing: the entry (created here if they had
 * not entered yet), the result, the post in the challenge's own feed and,
 * when the member leaves the switch on, the result card in the community
 * channel. A challenge that needs no review pays out here and now: XP, the
 * badge and a place on the board. One that does waits as 'submitted' for
 * an admin, exactly as before.
 */
export async function POST(req: NextRequest) {
  const check = await verifyAuthedNotTfaPending(req);
  if ('error' in check) return NextResponse.json({ error: check.error }, { status: check.status });
  const limit = await rateLimit({ scope: 'challenge-submit', key: check.uid, windowMs: 60_000, max: 6 });
  if (!limit.allowed) return NextResponse.json({ error: 'Too many tries. Wait a minute.' }, { status: 429 });
  const app = getAdminApp();
  if (!app) return NextResponse.json({ error: 'Firebase Admin not configured' }, { status: 500 });

  // Challenges are part of membership (the 'community' gate the screens
  // already apply); without this a signed-in non-member could send a result
  // straight to this route and collect the XP.
  const access = await verifyFeatureAccess(app, check.uid, 'community', { taste: false });
  if (!access.allowed) return NextResponse.json({ error: access.error }, { status: access.status });

  const body = await req.json().catch(() => null) as { challengeId?: string; result?: string; note?: string; proof?: unknown; share?: boolean } | null;
  const challengeId = typeof body?.challengeId === 'string' ? body.challengeId : '';
  const result = typeof body?.result === 'string' ? body.result.trim().slice(0, 80) : '';
  const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 2000) : '';
  const proof = cleanMediaList(body?.proof);
  if (!challengeId || !result) return NextResponse.json({ error: 'A result is required.' }, { status: 400 });

  const db = getAdminDb(app);
  const chRef = db.collection('challenges').doc(challengeId);
  const entryRef = chRef.collection('entries').doc(check.uid);
  const userRef = db.collection('users').doc(check.uid);

  let out: { status: 'submitted' | 'verified'; xp: number; newAchievements: string[] } | null = null;
  let c: FirebaseFirestore.DocumentData = {}, u: FirebaseFirestore.DocumentData = {};
  try {
    await db.runTransaction(async (tx) => {
      const [ch, entry, user] = await Promise.all([tx.get(chRef), tx.get(entryRef), tx.get(userRef)]);
      if (!ch.exists) throw new Error('Challenge not found');
      c = ch.data()!; u = user.data() ?? {};
      if (c.kind === 'daily') throw new Error('This challenge is done day by day.');
      if (!isOpen(c)) throw new Error('This challenge is not open for results.');
      const review = c.requireReview === true;
      if (review && proof.length === 0) throw new Error('Add a photo or clip as proof.');
      const e = entry.data();
      if (e && (e.status === 'submitted' || e.status === 'verified')) throw new Error('You have already sent a result.');
      if (e && e.status === 'rejected') throw new Error('Ask an admin to reopen your entry.');

      const resultValue = parseResultValue(c.resultType as ChallengeResultType, result);
      const status = review ? 'submitted' as const : 'verified' as const;
      const displayName = String(u.displayName || 'Athlete').slice(0, 80);
      const fields = {
        status, result,
        ...(resultValue !== undefined ? { resultValue } : {}),
        ...(proof.length ? { proof } : {}),
        ...(note ? { note } : {}),
        submittedAt: FieldValue.serverTimestamp(),
        ...(review ? {} : { reviewedAt: FieldValue.serverTimestamp() }),
      };
      if (e) tx.update(entryRef, fields);
      else {
        tx.set(entryRef, { challengeId, userId: check.uid, displayName, ...(u.photoURL ? { photoURL: String(u.photoURL) } : {}), enteredAt: FieldValue.serverTimestamp(), ...fields });
        tx.update(chRef, { entryCount: FieldValue.increment(1) });
      }
      // (A result used to be copied into the challenge's own feed as well. That
      // feed has no screen any more, so nothing is written there: with sharing
      // off, the note and proof stay on the entry only.)
      tx.update(chRef, { submissionCount: FieldValue.increment(1) });
      const paid = review ? { xp: 0, newAchievements: [] as string[] } : payFinish(tx, { chRef, userRef }, challengeId, c, u, result);
      out = { status, ...paid };
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Could not send your result';
    const known = /not found|not open|already|proof|reopen|day by day/i.test(msg);
    if (!known) console.error('[challenges/submit] failed:', err);
    return NextResponse.json({ error: known ? msg : 'Could not send your result. Try again.' }, { status: known ? 400 : 500 });
  }

  const done = out as unknown as { status: 'submitted' | 'verified'; xp: number; newAchievements: string[] };
  let postId: string | null = null;
  if (body?.share !== false) {
    postId = await postResultCard(db, {
      challengeId, challenge: c, uid: check.uid, user: u,
      line: resultLine(c.resultType as ChallengeResultType, result),
      verified: done.status === 'verified', note, media: proof,
    }).catch((e) => { console.error('[challenges/submit] channel post failed:', e); return null; });
    if (postId) await entryRef.update({ channelPostId: postId }).catch(() => {});
  }
  return NextResponse.json({ ok: true, ...done, posted: !!postId });
}
