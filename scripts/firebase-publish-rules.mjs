#!/usr/bin/env node
/**
 * Publishes firestore.rules from this checkout to production.
 *
 *   node --env-file=.env.production scripts/firebase-publish-rules.mjs            show the change only
 *   node --env-file=.env.production scripts/firebase-publish-rules.mjs --publish  publish it
 *
 * Without --publish it changes nothing: it prints the difference between
 * what is live and the file, and stops.
 *
 * With --publish it first saves what is live to ./firebase-live/ (ignored by
 * git), publishes the file exactly as it is on disk, then reads production
 * back and confirms it matches. Firebase checks the rules compile before
 * accepting them; if it refuses, production is left as it was.
 *
 * Firestore database rules only. Storage rules and indexes are not touched.
 */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getSecurityRules } from 'firebase-admin/security-rules';
import { lineDiff } from './lib/drift.mjs';

const FILE = 'firestore.rules';
const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail } = process.env;
const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
if (!projectId || !clientEmail || !privateKey) {
  console.error('Run this from the app directory with:\n  node --env-file=.env.production scripts/firebase-publish-rules.mjs');
  process.exit(1);
}
const publish = process.argv.includes('--publish');
const app = initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
const rules = getSecurityRules(app);
const contentOf = (ruleset) => ruleset?.source?.map((f) => f.content).join('\n') ?? '';

const wanted = readFileSync(FILE, 'utf8');
console.log(`Project: ${projectId}`);

let live;
try { live = await rules.getFirestoreRuleset(); }
catch (e) { console.error(`COULD NOT READ the live rules: ${String(e?.message ?? e).slice(0, 300)}\nNothing was changed.`); process.exit(1); }

const before = contentOf(live);
const d = lineDiff(before, wanted);
if (d.identical) { console.log(`Production already matches ${FILE}. Nothing to publish.`); process.exit(0); }

console.log(`Live ruleset created: ${live.createTime}`);
console.log(`Change: ${d.onlyInLive} line(s) removed from production (-), ${d.onlyInRepo} line(s) added (+).`);
console.log(d.text);

if (!publish) {
  console.log('\nNothing was changed. To publish exactly this change, run the same command with --publish');
  process.exit(0);
}

mkdirSync('firebase-live', { recursive: true });
const backup = `firebase-live/firestore.rules.before-${new Date().toISOString().replace(/[:.]/g, '-')}`;
writeFileSync(backup, before);
console.log(`\nSaved what was live to ${backup}`);

try { await rules.releaseFirestoreRulesetFromSource(wanted); }
catch (e) { console.error(`PUBLISH REFUSED: ${String(e?.message ?? e).slice(0, 600)}\nProduction is unchanged.`); process.exit(1); }

const after = contentOf(await rules.getFirestoreRuleset());
if (lineDiff(after, wanted).identical) { console.log(`PUBLISHED. Production now matches ${FILE}.`); process.exit(0); }
console.error(`Published, but production does not read back identical to ${FILE}. Run scripts/firebase-drift.mjs and send the output.`);
process.exit(1);
