#!/usr/bin/env node
/**
 * What the phone apps' store billing is set up as, read live from RevenueCat,
 * for both platforms. Writes nothing.
 *
 *   node --env-file=.env.production scripts/diagnose-store-billing.mjs [a-user-uid]
 *
 * Checks, per platform (Android = Google Play, iOS = App Store):
 *  - the app's public RevenueCat key answers, and which offering is "current";
 *  - the packages in it, each one's store product id, and whether it is the
 *    monthly or annual slot the paywall looks for;
 *  - the entitlement the server grants on (REVENUECAT_ENTITLEMENT) is attached;
 *  - the server-side settings the webhook needs.
 * With a uid, it also prints that customer's entitlements and subscriptions.
 *
 * What this cannot see: Google Play Console and App Store Connect themselves
 * (uploaded versions, testing tracks, licence testers, product status). Those
 * are listed at the end as checks to do by hand.
 */
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/lib/native/purchases.ts', import.meta.url), 'utf8');
const keys = {
  android: process.env.NEXT_PUBLIC_REVENUECAT_ANDROID_KEY || src.match(/goog_[A-Za-z0-9]+/)?.[0],
  ios: process.env.NEXT_PUBLIC_REVENUECAT_IOS_KEY || src.match(/appl_[A-Za-z0-9]+/)?.[0],
};
const entitlement = process.env.REVENUECAT_ENTITLEMENT || 'warfare_fitness_pro';
const uid = process.argv[2];
let problems = 0;
const bad = (m) => { problems++; console.log(`  FAIL  ${m}`); };
const ok = (m) => console.log(`  OK    ${m}`);
const info = (m) => console.log(`        ${m}`);

async function rc(path, key, platform) {
  const res = await fetch(`https://api.revenuecat.com/v1${path}`, { headers: { Authorization: `Bearer ${key}`, 'X-Platform': platform, 'Content-Type': 'application/json' } });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

console.log('\n== Server settings ==');
for (const [k, need] of [['REVENUECAT_WEBHOOK_AUTH', true], ['REVENUECAT_SECRET_KEY', false], ['REVENUECAT_ENTITLEMENT', false], ['REVENUECAT_PLAN_ID', false]]) {
  if (process.env[k]) ok(`${k} is set`);
  else if (need) bad(`${k} is not set: the webhook refuses every RevenueCat event, so no store purchase ever unlocks membership`);
  else info(`${k} not set${k === 'REVENUECAT_ENTITLEMENT' ? ` (using "${entitlement}")` : k === 'REVENUECAT_SECRET_KEY' ? ' (subscription transfers and referral days need it)' : ' (store members get full access)'}`);
}

for (const platform of ['android', 'ios']) {
  console.log(`\n== ${platform === 'android' ? 'Android / Google Play' : 'iOS / App Store'} ==`);
  const key = keys[platform];
  if (!key) { bad('no public RevenueCat key for this platform'); continue; }
  info(`public key ${key.slice(0, 9)}…`);
  const probe = `diag-${Date.now()}`;
  const off = await rc(`/subscribers/${probe}/offerings`, key, platform);
  if (off.status !== 200) { bad(`offerings request answered HTTP ${off.status}: ${JSON.stringify(off.body).slice(0, 200)}`); continue; }
  const current = off.body.current_offering_id;
  const offering = (off.body.offerings ?? []).find((o) => o.identifier === current);
  if (!current || !offering) { bad('no "current" offering: the paywall shows "Plans couldn\'t load"'); continue; }
  ok(`current offering "${current}" with ${offering.packages?.length ?? 0} package(s)`);
  const slots = new Set();
  for (const p of offering.packages ?? []) {
    const slot = p.identifier === '$rc_monthly' ? 'monthly' : p.identifier === '$rc_annual' ? 'annual' : `custom (${p.identifier})`;
    slots.add(slot);
    info(`package ${p.identifier} → store product "${p.platform_product_identifier}"  [${slot}]`);
  }
  if (!slots.has('monthly')) bad('no $rc_monthly package: the Vanguard (monthly) card has no store product');
  if (!slots.has('annual')) bad('no $rc_annual package: the Hero (yearly) card has no store product');
  const pidOf = (id) => offering.packages?.find((p) => p.identifier === id)?.platform_product_identifier;
  const m = pidOf('$rc_monthly'), y = pidOf('$rc_annual');
  if (m && y && m.split(':')[0] === y.split(':')[0] && m === y) bad(`$rc_monthly and $rc_annual both sell "${m}": the yearly card would sell the monthly subscription. Attach the yearly product to $rc_annual in RevenueCat.`);
  else if (y && /month/i.test(y)) bad(`$rc_annual sells "${y}", which looks like a monthly product`);
  if (platform === 'android') for (const p of offering.packages ?? []) {
    if (p.platform_product_identifier && !p.platform_product_identifier.includes(':')) info(`"${p.platform_product_identifier}" has no ":base-plan" part; Play subscriptions are normally imported as subscription:base-plan. Re-import it from Play if purchases fail.`);
  }
  // Which entitlement each product unlocks (public endpoint the SDK itself uses).
  const map = await rc('/product_entitlement_mapping', key, platform);
  if (map.status === 200) {
    const prods = map.body.product_entitlement_mapping ?? {};
    for (const p of offering.packages ?? []) {
      const pid = p.platform_product_identifier;
      const entry = prods[pid] ?? Object.values(prods).find((x) => x.product_identifier === pid?.split(':')[0]);
      const ents = entry?.entitlements ?? [];
      if (ents.includes(entitlement)) ok(`"${pid}" unlocks entitlement "${entitlement}"`);
      else bad(`"${pid}" does not unlock "${entitlement}" (it unlocks: ${ents.join(', ') || 'nothing'}); a purchase would not grant membership`);
    }
  } else info(`entitlement mapping not readable (HTTP ${map.status}); check it in the RevenueCat dashboard`);
}

if (uid) {
  console.log(`\n== Customer ${uid} ==`);
  if (!process.env.REVENUECAT_SECRET_KEY) bad('REVENUECAT_SECRET_KEY needed to read a customer');
  else {
    const res = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(uid)}`, { headers: { Authorization: `Bearer ${process.env.REVENUECAT_SECRET_KEY}` } });
    const s = (await res.json().catch(() => ({}))).subscriber ?? {};
    info(`entitlements: ${JSON.stringify(s.entitlements ?? {})}`);
    info(`subscriptions: ${JSON.stringify(s.subscriptions ?? {})}`);
  }
}

console.log(`
== Checks only the store consoles can answer ==
Google Play Console (package com.warfarefitness.app):
  1. The build on the phone (android/app/build.gradle: versionCode 11, versionName 1.0.10) is uploaded
     to a track (internal testing is enough) and signed by Play App Signing.
  2. The phone installed it FROM PLAY through that track's opt-in link, not from an APK / Android Studio.
     "This version of the app is not configured for billing through Google Play" is Play saying 1 or 2 is not true.
  3. Monetize > Subscriptions: each product id above exists, has an ACTIVE base plan, and is available in the tester's country.
  4. Setup > License testing: the tester's Google account is listed.
  5. RevenueCat > Project > Google Play app: package com.warfarefitness.app, service-account credentials valid
     ("Valid credentials" shown), Real-time developer notifications connected.
App Store Connect: the subscription group has both products "Ready to Submit" or approved, the free-trial
introductory offer covers each country, and sandbox testers are used on TestFlight.
`);
console.log(problems ? `${problems} problem(s) found in what RevenueCat can see.\n` : 'Nothing wrong in what RevenueCat can see; the remaining cause is in the store console checks above.\n');
process.exit(problems ? 1 : 0);
