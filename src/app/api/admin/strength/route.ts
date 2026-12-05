export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Admin side of Warfare Strength Ranks.
 * GET  overview: totals, sets and lifters per lift, rank distribution, open flags, config, version history.
 * POST { action }
 *   preview  { config }             what the member base would look like under an edited config
 *   publish  { config, note }       validates, stores as a new version, re-rates current rankings
 *   rollback { version }            republishes an earlier version as a new one
 *   rerate                          continues re-rating members under the published config (publish and
 *                                   rollback start it; a large member base takes several calls)
 *   flag     { id, resolve, clear } closes a flag; clear also puts the rating back on the boards
 *   suspend  { uid, exerciseId, suspended }
 */
import { NextRequest, NextResponse } from 'next/server';
import type { Firestore } from 'firebase-admin/firestore';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/verifyAdmin';
import { getStrengthConfig, clearStrengthConfigCache, readProfile, rebuildUserBoards } from '@/lib/strength/server';
import { validateConfig, type StrengthConfig } from '@/lib/strength/engine';
import { ratingsOverview, previewRerate, stepRerate, readRerateState } from '@/lib/strength/adminRerate';

export async function GET(req: NextRequest) {
  const check = await verifyAdmin(req);
  if ('error' in check) return NextResponse.json({ error: check.error }, { status: check.status });
  const app = getAdminApp();
  if (!app) return NextResponse.json({ error: 'Firebase Admin not configured' }, { status: 500 });
  const db = getAdminDb(app);
  const cfg = await getStrengthConfig(db, true);
  const [stats, lifters, overview, flags, versions, recent, rerate] = await Promise.all([
    db.collection('strengthStats').doc('global').get(),
    db.collection('strengthProfiles').where('sets', '>', 0).count().get(),
    ratingsOverview(db, cfg),
    db.collection('strengthFlags').where('resolved', '==', false).limit(100).get(),
    db.collection('strengthConfigVersions').orderBy('version', 'desc').limit(20).get(),
    db.collection('strengthProfiles').where('public', '==', true).count().get(),
    readRerateState(db),
  ]);
  const dist = overview.distribution, perLift = overview.perLift;
  const quant = (a: number[], q: number) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
  const sets = (stats.data()?.sets ?? {}) as Record<string, number>;
  return NextResponse.json({
    config: cfg, problems: validateConfig(cfg),
    totals: { lifters: lifters.data().count, sets: Object.values(sets).reduce((a, b) => a + b, 0), rankedLifts: Object.keys(cfg.exercises).filter((k) => cfg.exercises[k].enabled).length, onLeaderboards: recent.data().count },
    lifts: Object.values(cfg.exercises).map((m) => {
      const p = perLift[m.id] ?? { lifters: 0, scores: [], bw: [] }; const n = sets[m.id] ?? 0;
      return { id: m.id, name: m.name, enabled: m.enabled, sets: n, lifters: p.lifters,
        status: n < cfg.sample.experimental ? 'seed' : n < cfg.sample.provisional ? 'experimental' : n < cfg.sample.reliable ? 'provisional' : 'eligible',
        score: { p10: quant(p.scores, .1), p50: quant(p.scores, .5), p90: quant(p.scores, .9) }, bodyweight: { p10: quant(p.bw, .1), p50: quant(p.bw, .5), p90: quant(p.bw, .9) } };
    }),
    distribution: dist,
    // A re-rate that has not reached every member yet (see the rerate action).
    rerate: rerate && rerate.version === cfg.version && !rerate.done ? rerate : null,
    flags: flags.docs.map((d) => ({ id: d.id, ...d.data() })),
    demos: ((await db.collection('strengthConfig').doc('demos').get()).data() ?? {}) as Record<string, { videoUrl: string; name: string } | null>,
    versions: versions.docs.map((d) => { const v = d.data(); return { version: v.version, note: v.note ?? '', publishedAt: v.publishedAt ?? null, by: v.by ?? null }; }),
  });
}

export async function POST(req: NextRequest) {
  const check = await verifyAdmin(req);
  if ('error' in check) return NextResponse.json({ error: check.error }, { status: check.status });
  const app = getAdminApp();
  if (!app) return NextResponse.json({ error: 'Firebase Admin not configured' }, { status: 500 });
  const db = getAdminDb(app);
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const current = await getStrengthConfig(db, true);
  const audit = (what: string, detail: unknown) => db.collection('strengthAudit').add({ by: check.uid, what, detail: JSON.stringify(detail).slice(0, 1500), at: Date.now() }).catch(() => {});

  if (body.action === 'preview' || body.action === 'publish') {
    const cfg = body.config as StrengthConfig;
    if (!cfg || typeof cfg !== 'object' || !cfg.exercises || !cfg.ranks) return NextResponse.json({ error: 'Missing config' }, { status: 400 });
    const problems = validateConfig(cfg);
    if (body.action === 'preview') return NextResponse.json({ problems, preview: problems.length ? null : await previewRerate(db, cfg) });
    if (problems.length) return NextResponse.json({ error: 'Config is not valid', problems }, { status: 400 });
    const version = current.version + 1;
    const next: StrengthConfig = { ...cfg, version, calibratedAt: new Date().toISOString().slice(0, 10), note: String(body.note ?? cfg.note ?? '').slice(0, 300) };
    // Keep the outgoing config too, so a rollback always has something to return to.
    await db.collection('strengthConfigVersions').doc(String(current.version)).set({ version: current.version, config: current, note: current.note, publishedAt: current.calibratedAt }, { merge: true });
    await db.collection('strengthConfigVersions').doc(String(version)).set({ version, config: next, note: next.note, publishedAt: new Date().toISOString(), by: check.uid });
    await db.collection('strengthConfig').doc('current').set({ config: next });
    clearStrengthConfigCache();
    const result = await stepRerate(db, next, true);
    await audit('publish', { version, note: next.note, changed: result.changed, done: result.done });
    return NextResponse.json({ version, result });
  }
  if (body.action === 'rollback') {
    const snap = await db.collection('strengthConfigVersions').doc(String(body.version)).get();
    const old = snap.data()?.config as StrengthConfig | undefined;
    if (!old || validateConfig(old).length) return NextResponse.json({ error: 'That version cannot be restored' }, { status: 400 });
    const version = current.version + 1;
    const next = { ...old, version, calibratedAt: new Date().toISOString().slice(0, 10), note: `Rollback to version ${old.version}` };
    await db.collection('strengthConfigVersions').doc(String(version)).set({ version, config: next, note: next.note, publishedAt: new Date().toISOString(), by: check.uid });
    await db.collection('strengthConfig').doc('current').set({ config: next });
    clearStrengthConfigCache();
    const result = await stepRerate(db, next, true);
    await audit('rollback', { to: old.version, version });
    return NextResponse.json({ version, result });
  }
  if (body.action === 'rerate') {
    const result = await stepRerate(db, current, false);
    if (result.done) await audit('rerate', { version: current.version, users: result.users, changed: result.changed });
    return NextResponse.json({ version: current.version, result });
  }
  if (body.action === 'flag' && typeof body.id === 'string') {
    const ref = db.collection('strengthFlags').doc(body.id);
    const f = (await ref.get()).data();
    if (!f) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    await ref.update({ resolved: true, resolvedBy: check.uid, resolvedAt: Date.now(), outcome: body.clear ? 'cleared' : 'upheld' });
    if (f.kind === 'jump') {
      const rref = db.collection('strengthRatings').doc(`${f.uid}_${f.exerciseId}`);
      await rref.set(body.clear ? { review: false } : { review: false, suspended: true }, { merge: true });
      const prof = await readProfile(db, f.uid);
      await rebuildUserBoards(db, prof);
      // A cleared lift goes back into any challenge standings it was hidden from.
      if (body.clear) for (const cid of prof.challenges.slice(0, 20)) await db.collection('strengthChallenges').doc(cid).collection('entries').doc(f.uid).set({ review: false }, { merge: true }).catch(() => {});
    }
    await audit('flag', { id: body.id, clear: !!body.clear });
    return NextResponse.json({ ok: true });
  }
  if (body.action === 'suspend' && typeof body.uid === 'string' && typeof body.exerciseId === 'string') {
    await db.collection('strengthRatings').doc(`${body.uid}_${body.exerciseId}`).set({ suspended: body.suspended !== false }, { merge: true });
    await rebuildUserBoards(db, await readProfile(db, body.uid));
    await audit('suspend', { uid: body.uid, exerciseId: body.exerciseId, suspended: body.suspended !== false });
    return NextResponse.json({ ok: true });
  }
  // Demo clip for a lift, chosen from the exercise library. Not part of the scoring standards, so no new version.
  if (body.action === 'demo' && typeof body.exerciseId === 'string' && current.exercises[body.exerciseId]) {
    const url = typeof body.videoUrl === 'string' && /^https:\/\//.test(body.videoUrl) ? body.videoUrl.slice(0, 600) : null;
    await db.collection('strengthConfig').doc('demos').set({ [body.exerciseId]: url ? { videoUrl: url, name: String(body.name ?? '').slice(0, 120) } : null }, { merge: true });
    await audit('demo', { exerciseId: body.exerciseId, name: body.name ?? null });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
