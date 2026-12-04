#!/usr/bin/env node
/**
 * Removes the wrong `signupPlatform: 'android'` marker from accounts created
 * in the Android app on 4 Dec 2026 (see scripts/lib/androidMarkerFix.mjs).
 *
 *   node --env-file=.env.production scripts/fix-android-signup-marker.mjs          # dry run: lists, writes nothing
 *   node --env-file=.env.production scripts/fix-android-signup-marker.mjs --write  # applies
 *
 * Writes exactly one thing per affected account: deletes `signupPlatform`.
 * Never touches membership, coaching, purchases, trialUsedAt or anything else;
 * the write is a transaction that re-reads the document and only proceeds if
 * the marker is still 'android'. Safe to run twice. Each change is logged to
 * auditLog/{id} so it can be traced.
 */
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { classify, accessAfterFix } from './lib/androidMarkerFix.mjs';

const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail } = process.env;
const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
if (!projectId || !clientEmail || !privateKey) {
  console.error('Run from the app folder with:  node --env-file=.env.production scripts/fix-android-signup-marker.mjs');
  process.exit(1);
}
initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
const db = getFirestore();
const write = process.argv.includes('--write');

// Only documents that carry the marker are read.
const snap = await db.collection('users').where('signupPlatform', '==', 'android').get();
const cfg = (await db.collection('config').doc('membership').get()).data() ?? {};
const rows = snap.docs.map((d) => ({ id: d.id, data: d.data(), ...classify(d.data()) }));
const fix = rows.filter((r) => r.action === 'fix');
const review = rows.filter((r) => r.action === 'review');

console.log(`\n${snap.size} account(s) with signupPlatform 'android': ${fix.length} to fix, ${review.length} left for review.\n`);
for (const r of fix) {
  const m = r.data.membership ?? {};
  console.log(`  FIX     ${r.id}  ${r.data.email ?? ''}  membership=${m.status ?? 'none'}${m.source ? `/${m.source}` : ''}`);
}
for (const r of review) console.log(`  REVIEW  ${r.id}  ${r.data.email ?? ''}  (${r.reason})`);

if (!write) {
  console.log('\nDry run: nothing written. Re-run with --write to apply.\n');
  process.exit(0);
}

let done = 0;
for (const r of fix) {
  const ref = db.collection('users').doc(r.id);
  const changed = await db.runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data();
    if (classify(cur).action !== 'fix') return false;
    tx.update(ref, { signupPlatform: FieldValue.delete() });
    tx.set(db.collection('auditLog').doc(), {
      action: 'fix-android-signup-marker', uid: r.id, removed: { signupPlatform: 'android' },
      membershipUntouched: cur.membership ?? null, at: FieldValue.serverTimestamp(),
    });
    return true;
  });
  if (changed) done++;
}

// Verify by reading every account back.
console.log(`\nUpdated ${done} account(s). Verifying:\n`);
let bad = 0;
for (const r of fix) {
  const after = (await db.collection('users').doc(r.id).get()).data() ?? {};
  const markerGone = after.signupPlatform === undefined;
  const memberSame = JSON.stringify(after.membership ?? null) === JSON.stringify(r.data.membership ?? null)
    && JSON.stringify(after.coaching ?? null) === JSON.stringify(r.data.coaching ?? null);
  if (!markerGone || !memberSame) bad++;
  const access = accessAfterFix(after, cfg);
  console.log(`  ${markerGone && memberSame ? 'OK  ' : 'FAIL'}  ${r.id}  marker ${markerGone ? 'removed' : 'STILL THERE'}, subscription ${memberSame ? 'unchanged' : 'CHANGED'}, now: ${access.detail}`);
}
console.log(bad ? `\n${bad} account(s) did not verify. Look at the FAIL lines.\n` : '\nAll fixed accounts verified.\n');
process.exit(bad ? 1 : 0);
