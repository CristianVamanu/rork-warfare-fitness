import { getAuth } from 'firebase-admin/auth';
import { resolveAccountEmail } from './accountEmail';
import { getStorage } from 'firebase-admin/storage';
import type { App } from 'firebase-admin/app';
import type { Firestore } from 'firebase-admin/firestore';
import { getStripe } from '@/lib/stripe';
import { deleteR2Prefix } from '@/lib/r2';
import { deleteExtraUserData, exportExtraUserData } from './accountDeletionExtras';

/**
 * Collections that store docs keyed by `userId` (not by uid-as-doc-id) —
 * every one of these needs an explicit query + batch delete, since
 * Firestore has no cascade-delete of its own.
 */
const USER_FIELD_COLLECTIONS = [
  'events',
  'meals',        // legacy, pre-events-migration
  'waterLogs',    // legacy
  'workoutLogs',  // legacy
  'weightLogs',
  'prPosts',
  'progressPhotos',
  'notifications',
  'coachingApplications',
  'trainerApplications',
  // All of the below were previously missed, leaving a "deleted" account's
  // data behind — most visibly communityActivity, which is publicly
  // readable and kept the ex-user's displayName in the Live Activity feed.
  'communityActivity',
  'goals',
  'ptTestResults',
  // Keyed `${uid}_${date}` but also carries a userId field, so the same
  // query path works — no doc-id range scan needed.
  'habitLogs',
  // Community feed posts (src/lib/firestore.ts createPost()) — same class
  // of leak as communityActivity: keyed by userId, with userDisplayName/
  // userPhotoURL embedded, publicly readable, and not swept previously.
  'posts',
  // Wearable day summaries from the native apps (/api/health/sync). Keyed
  // `${uid}_${date}` with a userId field, like habitLogs.
  'healthDays',
  // Weekly coach reports (/api/ai/weekly-report), `${uid}_${week}` with a userId field.
  'weeklyReports',
] as const;

/** Docs keyed directly by uid — a straight doc().delete(), no query needed. */
const USER_ID_DOC_COLLECTIONS = [
  'users',
  'userPreferences',
  // The public leaderboard mirror — holds displayName/xp/streak. Without
  // this, a deleted user stayed listed by name on the public leaderboard
  // (including the logged-out landing page) indefinitely.
  'leaderboardPublic',
  // Any in-flight 2FA code for this account.
  'twoFactorCodes',
  // Email-confirmation code and the lifetime change counter (server-only docs).
  'emailVerifyCodes',
  'emailChangeCounts',
] as const;

async function deleteByQuery(db: Firestore, collection: string, field: string, uid: string) {
  const snap = await db.collection(collection).where(field, '==', uid).get();
  if (snap.empty) return 0;
  const batches: Promise<unknown>[] = [];
  let batch = db.batch();
  let count = 0;
  for (const doc of snap.docs) {
    batch.delete(doc.ref);
    count++;
    if (count % 400 === 0) {
      batches.push(batch.commit());
      batch = db.batch();
    }
  }
  batches.push(batch.commit());
  await Promise.all(batches);
  return snap.size;
}

/** Best-effort — a missing/inaccessible bucket path shouldn't block the rest of deletion. */
async function deleteStorageFolder(app: App, prefix: string) {
  try {
    const bucket = getStorage(app).bucket();
    await bucket.deleteFiles({ prefix });
  } catch (err) {
    console.error(`[accountDeletion] Storage cleanup failed for prefix "${prefix}":`, err);
  }
}

export interface DeletionSummary {
  firestoreDocsDeleted: number;
  authAccountDeleted: boolean;
  storageCleaned: boolean;
}

/**
 * Full account teardown — Firestore data across every collection that
 * references this user, their Auth account, and their Storage files.
 * Used by both the admin "remove client" action and self-service account
 * deletion, so a removed user is actually gone, not just hidden from the
 * client list while every workout, meal, PR post, and progress photo they
 * ever logged sits around orphaned in the database indefinitely.
 */
export async function deleteUserCompletely(app: App, db: Firestore, uid: string): Promise<DeletionSummary> {
  let firestoreDocsDeleted = 0;
  let accountEmail: string | null = null;

  // Cancel every live Stripe subscription BEFORE wiping the user doc — once
  // deleted, the app has no record of any stripeSubscriptionId and no way
  // to stop future billing, so a self-deleted (or admin-removed) user would
  // otherwise keep getting charged indefinitely with no account left to
  // dispute it from. membership and coaching are separate subscriptions —
  // a user can hold both at once — so both need to be cancelled, not just
  // whichever one happens to be checked.
  try {
    const userSnap = await db.collection('users').doc(uid).get();
    const membershipSubId = userSnap.data()?.membership?.stripeSubscriptionId as string | undefined;
    const coachingSubId = userSnap.data()?.coaching?.stripeSubscriptionId as string | undefined;
    const email = await resolveAccountEmail(uid, userSnap.data()?.email as string | undefined);
    accountEmail = email ?? null;
    const subIds = Array.from(new Set([membershipSubId, coachingSubId].filter((id): id is string => !!id)));
    if (subIds.length > 0) {
      const stripe = await getStripe();
      for (const subId of subIds) {
        // Each subscription gets its own try. Shared one, and a member holding
        // BOTH membership and coaching who hit any error on the first would
        // never have the second cancelled — it would bill their card forever,
        // with the account that named it already gone.
        try {
          await stripe.subscriptions.cancel(subId);
          console.log(`[accountDeletion] Cancelled Stripe subscription ${subId} for user ${uid}`);
        } catch (err) {
          // "No such subscription" is the outcome we wanted: it is already
          // gone from Stripe (deleted in the dashboard, or a test-mode id
          // under live keys). Nothing can bill this card, so it is not an
          // orphan and not an error.
          if ((err as { code?: string })?.code === 'resource_missing') {
            console.log(`[accountDeletion] ${subId} for ${uid} no longer exists in Stripe — nothing to cancel`);
            continue;
          }
          console.error(`[accountDeletion] Could not cancel ${subId} for ${uid}:`, err);
          // A console line is not a record. Deletion continues either way (a
          // GDPR erasure must not be blocked by Stripe being down), so without
          // this the only trace of a subscription still charging a deleted
          // account's card is a log line nobody is reading. Written before the
          // wipe, in a collection firestore.rules has no match for — so it is
          // server-only and survives the account it refers to.
          await db.collection('orphanedSubscriptions').doc(subId).set({
            subscriptionId: subId,
            uid,
            email: email ?? null,
            reason: err instanceof Error ? err.message : String(err),
            createdAt: new Date(),
            resolved: false,
          }).catch(() => {});
        }
      }
    }
  } catch (err) {
    // Reading the user doc, or constructing the Stripe client, failed — so we
    // never learned which subscriptions exist. Nothing to record but the fact.
    console.error(`[accountDeletion] Stripe subscription cancellation failed for ${uid}:`, err);
  }

  for (const collection of USER_FIELD_COLLECTIONS) {
    firestoreDocsDeleted += await deleteByQuery(db, collection, 'userId', uid);
  }

  // Strength ranks (public board rows carry name, photo and country),
  // challenge entries, referral records, personal programs and the email
  // log. None is keyed the way the sweeps here look for; see the module.
  // Its own try: one of these failing must not leave the account half
  // deleted with the sign-in still alive.
  try {
    firestoreDocsDeleted += await deleteExtraUserData(db, uid, accountEmail);
  } catch (err) {
    console.error(`[accountDeletion] extra data cleanup failed for ${uid}:`, err);
  }

  // Channel posts (channels/{channelId}/posts) and their replies
  // (channels/{channelId}/posts/{postId}/replies) — both userId-keyed,
  // both publicly readable, and not reachable by a top-level collection
  // query since they're nested under each channel. collectionGroup finds
  // every 'posts'/'replies' subcollection regardless of which channel/post
  // it lives under (this also matches the top-level 'posts' community feed
  // collection, which is fine — it's already gone from the loop above by
  // this point, so the second delete attempt is just a harmless no-op).
  for (const groupName of ['posts', 'replies'] as const) {
    const groupSnap = await db.collectionGroup(groupName).where('userId', '==', uid).get();
    if (groupSnap.empty) continue;
    const batches: Promise<unknown>[] = [];
    let batch = db.batch();
    let count = 0;
    for (const doc of groupSnap.docs) {
      batch.delete(doc.ref);
      count++;
      if (count % 400 === 0) {
        batches.push(batch.commit());
        batch = db.batch();
      }
    }
    batches.push(batch.commit());
    await Promise.all(batches);
    firestoreDocsDeleted += groupSnap.size;
  }

  // conversations use adminId/userId, not a single `userId` field
  const convSnap = await db.collection('conversations').where('userId', '==', uid).get();
  for (const conv of convSnap.docs) {
    const messagesSnap = await conv.ref.collection('messages').get();
    const batch = db.batch();
    messagesSnap.docs.forEach((m) => batch.delete(m.ref));
    batch.delete(conv.ref);
    await batch.commit();
    firestoreDocsDeleted += messagesSnap.size + 1;
  }

  // Support tickets and their messages — added after the deletion list was
  // written, so a deleted member's entire support history (their own words,
  // their email, their screenshots' URLs) survived erasure.
  const ticketSnap = await db.collection('supportTickets').where('userId', '==', uid).get();
  for (const ticket of ticketSnap.docs) {
    const messagesSnap = await ticket.ref.collection('messages').get();
    const batch = db.batch();
    messagesSnap.docs.forEach((m) => batch.delete(m.ref));
    batch.delete(ticket.ref);
    await batch.commit();
    firestoreDocsDeleted += messagesSnap.size + 1;
  }

  // The Stripe customer reverse index (stripeCustomers/{cid} → uid) and the
  // email-change / verification bookkeeping are server-only docs keyed by
  // this account. None referenced the user by a `userId` field, so the
  // generic sweeps above never found them.
  const custSnap = await db.collection('stripeCustomers').where('uid', '==', uid).get();
  for (const c of custSnap.docs) { await c.ref.delete(); firestoreDocsDeleted++; }

  for (const collection of USER_ID_DOC_COLLECTIONS) {
    const ref = db.collection(collection).doc(uid);
    const snap = await ref.get();
    if (snap.exists) {
      await ref.delete();
      firestoreDocsDeleted++;
    }
  }

  // Uploads live in R2, not Firebase Storage — the deleteStorageFolder calls
  // below only ever cleaned the latter, which nothing writes to any more.
  for (const root of ['support', 'progressPhotos', 'prPosts', 'community']) {
    try {
      const n = await deleteR2Prefix(`${root}/${uid}/`);
      if (n) console.log(`[accountDeletion] removed ${n} R2 object(s) under ${root}/${uid}/`);
    } catch (err) {
      console.error(`[accountDeletion] R2 cleanup failed for ${root}/${uid}/:`, err);
    }
  }
  // Progress photos may live in the private bucket (lib/privateMedia.ts).
  // A no-op when no private bucket is configured.
  try {
    const n = await deleteR2Prefix(`progressPhotos/${uid}/`, 'R2_PRIVATE_BUCKET_NAME');
    if (n) console.log(`[accountDeletion] removed ${n} private R2 object(s) under progressPhotos/${uid}/`);
  } catch (err) {
    console.error(`[accountDeletion] private R2 cleanup failed for progressPhotos/${uid}/:`, err);
  }

  // Subcollections Firestore never cascade-deletes on its own, even once
  // the parent doc is gone:
  //  - pushSubscriptions/{uid}/devices/{deviceId} (one doc per device)
  //  - trustedDevices/{uid}/devices/{deviceId}    (2FA "remember this device")
  //  - users/{uid}/usage/{feature}_{date}         (daily AI/scan usage counters)
  for (const [parent, sub] of [
    ['pushSubscriptions', 'devices'],
    ['trustedDevices', 'devices'],
    ['users', 'usage'],
  ] as const) {
    const subSnap = await db.collection(parent).doc(uid).collection(sub).get();
    if (subSnap.empty) continue;
    const batch = db.batch();
    subSnap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    firestoreDocsDeleted += subSnap.size;
  }

  await deleteStorageFolder(app, `users/${uid}/`);
  await deleteStorageFolder(app, `progressPhotos/${uid}/`);
  await deleteStorageFolder(app, `prPosts/${uid}/`);

  let authAccountDeleted = false;
  try {
    await getAuth(app).deleteUser(uid);
    authAccountDeleted = true;
  } catch (err) {
    // e.g. user already deleted from Auth previously — non-fatal, Firestore
    // cleanup above already happened and is the part that actually matters.
    console.error(`[accountDeletion] Auth deletion failed for ${uid}:`, err);
  }

  return { firestoreDocsDeleted, authAccountDeleted, storageCleaned: true };
}

/** Everything the app holds about a user, for self-service export (GDPR data portability). */
export async function exportUserData(db: Firestore, uid: string): Promise<Record<string, unknown>> {
  const result: Record<string, unknown> = {};

  const userSnap = await db.collection('users').doc(uid).get();
  result.profile = userSnap.exists ? userSnap.data() : null;

  for (const collection of USER_FIELD_COLLECTIONS) {
    const snap = await db.collection(collection).where('userId', '==', uid).get();
    result[collection] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  const prefsSnap = await db.collection('userPreferences').doc(uid).get();
  result.preferences = prefsSnap.exists ? prefsSnap.data() : null;

  // Support conversations are the member's own words — portability has to
  // include them, and erasure (above) has to remove them.
  const ticketSnap = await db.collection('supportTickets').where('userId', '==', uid).get();
  result.supportTickets = await Promise.all(ticketSnap.docs.map(async (t) => {
    const messages = await t.ref.collection('messages').get();
    return { id: t.id, ...t.data(), messages: messages.docs.map((m) => ({ id: m.id, ...m.data() })) };
  }));

  // Strength data, challenge entries, personal programs and referral records.
  try { Object.assign(result, await exportExtraUserData(db, uid)); }
  catch (err) { console.error(`[accountDeletion] extra data export failed for ${uid}:`, err); }

  return result;
}
