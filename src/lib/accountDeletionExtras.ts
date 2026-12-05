import type { Firestore, DocumentReference } from 'firebase-admin/firestore';

/**
 * The parts of an account that are not keyed by a `userId` field or by the
 * uid as a top-level doc id, so the generic sweeps in accountDeletion never
 * reached them: strength ranks, challenge entries, referral records, custom
 * programs and the email log. Kept apart from accountDeletion so it has no
 * Auth, Stripe or storage in it and can be tested against a plain fake.
 *
 * Call it BEFORE the top-level docs are deleted: it reads the strength
 * profile and the referredBy pointer to find rows stored under other paths.
 */

const boardId = (exerciseId: string, facet: string) => `${exerciseId}__${facet}`;

async function removeAll(refs: DocumentReference[]): Promise<number> {
  for (const r of refs) await r.delete();
  return refs.length;
}

async function removeWhere(db: Firestore, collection: string, field: string, value: string, keep?: (d: Record<string, unknown>) => boolean): Promise<number> {
  const snap = await db.collection(collection).where(field, '==', value).get();
  return removeAll(snap.docs.filter((d) => !keep || !keep(d.data())).map((d) => d.ref));
}

/** Strength: public board rows (name, photo, country), ratings, logged sets, flags, challenge entries, the profile. */
async function deleteStrength(db: Firestore, uid: string): Promise<number> {
  let n = 0;
  const profileRef = db.collection('strengthProfiles').doc(uid);
  const profile = (await profileRef.get()).data() as { challenges?: unknown; sex?: string | null; country?: string | null; band?: string | null } | undefined;

  const ratings = await db.collection('strengthRatings').where('uid', '==', uid).get();
  for (const r of ratings.docs) {
    const d = r.data() as { exerciseId?: string; facets?: unknown };
    const facets = Array.isArray(d.facets) ? d.facets.filter((f): f is string => typeof f === 'string') : [];
    // A board row is only ever written for a facet recorded on the rating
    // (syncBoards stores the list it wrote), so this reaches every row.
    if (d.exerciseId) for (const f of facets) {
      const row = db.collection('strengthBoards').doc(boardId(d.exerciseId, f)).collection('entries').doc(uid);
      if ((await row.get()).exists) { await row.delete(); n++; }
    }
    await r.ref.delete(); n++;
  }

  const joined = Array.isArray(profile?.challenges) ? profile!.challenges.filter((c): c is string => typeof c === 'string') : [];
  for (const id of joined) {
    const row = db.collection('strengthChallenges').doc(id).collection('entries').doc(uid);
    if ((await row.get()).exists) { await row.delete(); n++; }
  }

  n += await removeWhere(db, 'strengthSets', 'uid', uid);
  n += await removeWhere(db, 'strengthFlags', 'uid', uid);
  n += await removeWhere(db, 'strengthEvents', 'uid', uid);
  if (profile) { await profileRef.delete(); n++; }
  return n;
}

/** Entries in the daily and result challenges, with the counts on the challenge kept true. */
async function deleteChallengeEntries(db: Firestore, uid: string): Promise<number> {
  let n = 0;
  const challenges = await db.collection('challenges').get();
  for (const ch of challenges.docs) {
    const entryRef = ch.ref.collection('entries').doc(uid);
    const entry = await entryRef.get();
    if (!entry.exists) continue;
    const e = entry.data() as { status?: string; submittedAt?: unknown };
    const c = ch.data() as { entryCount?: number; submissionCount?: number; verifiedCount?: number };
    const down = (v: number | undefined) => Math.max(0, (v ?? 0) - 1);
    await ch.ref.update({
      entryCount: down(c.entryCount),
      ...(e.submittedAt ? { submissionCount: down(c.submissionCount) } : {}),
      ...(e.status === 'verified' ? { verifiedCount: down(c.verifiedCount) } : {}),
    });
    await entryRef.delete(); n++;
  }
  return n;
}

/**
 * Referral records that name this account. The reward ledger of the person
 * who referred them (referralRewards) is left: it is that person's earnings
 * record and holds only an id.
 */
async function deleteReferrals(db: Firestore, uid: string): Promise<number> {
  let n = 0;
  n += await removeWhere(db, 'referralCodes', 'uid', uid);
  const mine = db.collection('referralJoins').doc(uid);
  n += await removeAll((await mine.collection('members').get()).docs.map((d) => d.ref));
  if ((await mine.get()).exists) { await mine.delete(); n++; }

  const pointer = db.collection('referredBy').doc(uid);
  const pointerSnap = await pointer.get();
  const referrerUid = pointerSnap.data()?.referrerUid as string | undefined;
  if (referrerUid) {
    const row = db.collection('referralJoins').doc(referrerUid).collection('members').doc(uid);
    if ((await row.get()).exists) { await row.delete(); n++; }
  }
  if (pointerSnap.exists) { await pointer.delete(); n++; }

  const credit = db.collection('referralCredits').doc(uid);
  if ((await credit.get()).exists) { await credit.delete(); n++; }
  n += await removeWhere(db, 'communityCredits', 'uid', uid);
  return n;
}

export async function deleteExtraUserData(db: Firestore, uid: string, email?: string | null): Promise<number> {
  let n = 0;
  n += await deleteStrength(db, uid);
  n += await deleteChallengeEntries(db, uid);
  n += await deleteReferrals(db, uid);
  // Programs the member built for themselves. Shared catalogue programs are
  // never theirs to remove, whatever ownerId says.
  n += await removeWhere(db, 'programs', 'ownerId', uid, (d) => d.visibility !== 'personal');
  // The log of emails sent to them: rows carry the address.
  n += await removeWhere(db, 'emailLog', 'uid', uid);
  if (email) n += await removeWhere(db, 'emailLog', 'to', email);
  return n;
}

/** The same data, for the "download my data" export. */
export async function exportExtraUserData(db: Firestore, uid: string): Promise<Record<string, unknown>> {
  const rows = async (collection: string, field: string) =>
    (await db.collection(collection).where(field, '==', uid).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const one = async (collection: string) => { const s = await db.collection(collection).doc(uid).get(); return s.exists ? s.data() : null; };
  const challengeEntries: unknown[] = [];
  for (const ch of (await db.collection('challenges').get()).docs) {
    const e = await ch.ref.collection('entries').doc(uid).get();
    if (e.exists) challengeEntries.push({ challengeId: ch.id, ...e.data() });
  }
  return {
    strengthProfile: await one('strengthProfiles'),
    strengthRatings: await rows('strengthRatings', 'uid'),
    strengthSets: await rows('strengthSets', 'uid'),
    challengeEntries,
    customPrograms: (await rows('programs', 'ownerId')).filter((p) => (p as { visibility?: string }).visibility === 'personal'),
    referralCodes: await rows('referralCodes', 'uid'),
    referralCredit: await one('referralCredits'),
  };
}
