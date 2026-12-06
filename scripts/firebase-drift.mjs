#!/usr/bin/env node
/**
 * Does production Firebase match this repository?
 *
 *   node --env-file=.env.production scripts/firebase-drift.mjs
 *
 * READ-ONLY. It publishes nothing, writes nothing and changes nothing: it
 * fetches the Firestore security rules, the Storage rules and the Firestore
 * indexes that are live, and compares them with firestore.rules,
 * storage.rules and firestore.indexes.json in this checkout.
 *
 * Why it exists: the deploy does not publish rules or indexes (it needs a
 * FIREBASE_TOKEN the server does not have), so a rule or index committed
 * here reaches production only when someone publishes it by hand. This says
 * whether the two have drifted, and exactly how, BEFORE anything is published,
 * so a working production rule is never overwritten blindly.
 *
 * Add --save to also write what is live to ./firebase-live/ (ignored by git)
 * as a copy to keep before any publish.
 */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getSecurityRules } from 'firebase-admin/security-rules';
import { lineDiff, compareIndexes, compareFieldOverrides } from './lib/drift.mjs';

const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail } = process.env;
const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
if (!projectId || !clientEmail || !privateKey) {
  console.error('Run this from the app directory with:\n  node --env-file=.env.production scripts/firebase-drift.mjs');
  process.exit(1);
}
const save = process.argv.includes('--save');
const storageBucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || undefined;
const app = initializeApp({ credential: cert({ projectId, clientEmail, privateKey }), ...(storageBucket ? { storageBucket } : {}) });
const line = (s = '') => console.log(s);
const head = (s) => { line(); line(`== ${s} ${'='.repeat(Math.max(3, 70 - s.length))}`); };
let drift = 0, unknown = 0;
const keep = (name, content) => { if (!save) return; mkdirSync('firebase-live', { recursive: true }); writeFileSync(`firebase-live/${name}`, content); };

line(`Project: ${projectId}    (read-only check, ${new Date().toISOString()})`);

// ── Rules ───────────────────────────────────────────────────────────────────
async function rules(label, file, fetchLive) {
  head(label);
  let live;
  try { live = await fetchLive(); } catch (e) { unknown++; line(`COULD NOT READ the live rules: ${String(e?.message ?? e).slice(0, 240)}`); line('(this service account may lack permission; nothing is concluded about them)'); return; }
  if (!live) { line('No rules are published for this product.'); return; }
  const content = live.source?.map((f) => f.content).join('\n') ?? '';
  keep(file, content);
  line(`Live ruleset created: ${live.createTime}`);
  const d = lineDiff(content, readFileSync(file, 'utf8'));
  if (d.identical) { line(`IDENTICAL to ${file} in this checkout.`); return; }
  drift++;
  line(`DIFFERENT from ${file}: ${d.onlyInLive} line(s) only in production (-), ${d.onlyInRepo} line(s) only in the repository (+).`);
  line(d.text);
}
await rules('Firestore security rules', 'firestore.rules', () => getSecurityRules(app).getFirestoreRuleset());
// No guessing here: any failure to read is reported as "could not read", never as "none published".
if (storageBucket) await rules('Storage security rules', 'storage.rules', () => getSecurityRules(app).getStorageRuleset());
else { head('Storage security rules'); unknown++; line('NOT CHECKED: NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET is not set in this environment, so the bucket is unknown.'); }

// ── Indexes ─────────────────────────────────────────────────────────────────
let token = '';
try { token = (await app.options.credential.getAccessToken()).access_token; } catch (e) { token = ''; line(); line(`COULD NOT SIGN IN to read indexes: ${String(e?.message ?? e).slice(0, 200)}`); }
async function listAll(path, key) {
  const out = []; let pageToken = '';
  do {
    // No pageSize: this API rejects any value but its own default ("Only 0 is supported").
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/${path}${pageToken ? `${path.includes('?') ? '&' : '?'}pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
    const json = await res.json(); out.push(...(json[key] ?? [])); pageToken = json.nextPageToken ?? '';
  } while (pageToken);
  return out;
}
const repo = JSON.parse(readFileSync('firestore.indexes.json', 'utf8'));
const show = (title, list) => { line(`${title}: ${list.length}`); for (const k of list) line(`    ${k}`); };

head('Firestore composite indexes');
try {
  if (!token) throw new Error('no access token (see above)');
  const live = await listAll('collectionGroups/-/indexes', 'indexes');
  keep('indexes.json', JSON.stringify(live, null, 2));
  const c = compareIndexes(repo.indexes ?? [], live);
  line(`In the repository: ${(repo.indexes ?? []).length}.  Live: ${live.length}.  Matching and ready: ${c.matching.length}.`);
  if (c.missingInLive.length) { drift++; show('MISSING in production (queries that need these fall back or fail)', c.missingInLive); }
  if (c.notReady.length) { drift++; show('Present but not ready', c.notReady); }
  if (c.onlyInLive.length) { drift++; show('Only in production (publishing the repository file would DELETE these)', c.onlyInLive); }
  if (!c.missingInLive.length && !c.notReady.length && !c.onlyInLive.length) line('IDENTICAL.');
} catch (e) { unknown++; line(`COULD NOT READ the live indexes: ${e?.message ?? e}`); }

head('Firestore single-field overrides');
try {
  if (!token) throw new Error('no access token (see above)');
  const live = await listAll('collectionGroups/-/fields?filter=indexConfig.usesAncestorConfig:false', 'fields');
  keep('field-overrides.json', JSON.stringify(live, null, 2));
  const c = compareFieldOverrides(repo.fieldOverrides ?? [], live);
  line(`In the repository: ${(repo.fieldOverrides ?? []).length}.  Matching: ${c.matching.length}.`);
  if (c.missingInLive.length) { drift++; show('MISSING or different in production', c.missingInLive); }
  if (c.onlyInLive.length) { drift++; show('Only in production (publishing the repository file would REMOVE these)', c.onlyInLive); }
  if (!c.missingInLive.length && !c.onlyInLive.length) line('IDENTICAL.');
} catch (e) { unknown++; line(`COULD NOT READ the live field overrides: ${e?.message ?? e}`); }

head('Result');
line(drift === 0 && unknown === 0 ? 'Production matches the repository. Nothing to publish.'
  : `${drift} area(s) differ${unknown ? `, ${unknown} could not be read` : ''}. Nothing was changed. Send this output back before publishing anything.`);
if (save) line('What is live was saved under ./firebase-live/ .');
process.exit(0);
