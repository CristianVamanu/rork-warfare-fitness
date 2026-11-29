export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET  the member's strength profile, their rating in every ranked lift and
 *      the published config (rank names, thresholds, anchors for the calculator).
 * POST { public?, country?, notify?, showcase? } privacy and preferences.
 */
import { NextRequest, NextResponse } from 'next/server';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { verifyAuthedNotTfaPending } from '@/lib/verifyAdmin';
import { getStrengthConfig, readProfile, rebuildUserBoards, boardPosition, type StrengthProfile } from '@/lib/strength/server';
import { bwBand } from '@/lib/strength/engine';

export async function GET(req: NextRequest) {
  const auth = await verifyAuthedNotTfaPending(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const app = getAdminApp();
  if (!app) return NextResponse.json({ error: 'Firebase Admin not configured' }, { status: 500 });
  const db = getAdminDb(app);
  const [cfg, profile, ratings, user, stats, demos] = await Promise.all([
    getStrengthConfig(db), readProfile(db, auth.uid),
    db.collection('strengthRatings').where('uid', '==', auth.uid).get(),
    db.collection('users').doc(auth.uid).get(),
    db.collection('strengthStats').doc('global').get(),
    db.collection('strengthConfig').doc('demos').get(),
  ]);
  const u = user.data() ?? {};
  const sex = u.sex ?? u.onboarding?.sex ?? null;
  const bodyweightKg = typeof u.currentWeightKg === 'number' && u.currentWeightKg > 0 ? u.currentWeightKg : (u.weightGoal?.startWeightKg ?? null);
  const positions = profile.public ? await Promise.all([boardPosition(db, 'overall', 'all', auth.uid), profile.country ? boardPosition(db, 'overall', `c:${profile.country}`, auth.uid) : null]) : [null, null];
  return NextResponse.json({
    config: cfg,
    profile: { ...profile, sex: sex === 'male' || sex === 'female' ? sex : null, band: bodyweightKg ? bwBand(bodyweightKg) : null },
    bodyweightKg,
    ratings: ratings.docs.filter((d) => d.data().exerciseId !== 'overall').map((d) => { const r = d.data(); return { exerciseId: r.exerciseId, best: r.best, last: r.last ?? null, history: r.history ?? [], count: r.count ?? 0, review: !!r.review, suspended: !!r.suspended }; }),
    positions: { global: positions[0], country: positions[1] },
    samples: (stats.data()?.sets ?? {}) as Record<string, number>,
    // Demo clips the admin picked per lift (videoUrl), by lift id.
    demos: Object.fromEntries(Object.entries(demos.data() ?? {}).filter(([, v]) => v && typeof (v as { videoUrl?: string }).videoUrl === 'string').map(([k, v]) => [k, (v as { videoUrl: string }).videoUrl])),
  });
}

export async function POST(req: NextRequest) {
  const auth = await verifyAuthedNotTfaPending(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const app = getAdminApp();
  if (!app) return NextResponse.json({ error: 'Firebase Admin not configured' }, { status: 500 });
  const db = getAdminDb(app);
  const body = await req.json().catch(() => ({})) as { public?: unknown; country?: unknown; notify?: { rankUp?: unknown; near?: unknown }; showcase?: unknown };
  const profile = await readProfile(db, auth.uid);
  const user = (await db.collection('users').doc(auth.uid).get()).data() ?? {};
  const next: StrengthProfile = { ...profile, name: String(user.displayName || profile.name).slice(0, 40), photo: typeof user.photoURL === 'string' ? user.photoURL : null };
  if (typeof body.public === 'boolean') next.public = body.public;
  if (body.country === null || body.country === '') next.country = null;
  else if (typeof body.country === 'string' && /^[A-Z]{2}$/.test(body.country)) next.country = body.country;
  if (body.notify) next.notify = { rankUp: body.notify.rankUp !== false, near: body.notify.near !== false };
  if (Array.isArray(body.showcase)) next.showcase = body.showcase.filter((x): x is string => typeof x === 'string').slice(0, 3);
  await db.collection('strengthProfiles').doc(auth.uid).set(next, { merge: true });
  if (next.public !== profile.public || next.country !== profile.country) await rebuildUserBoards(db, next);
  return NextResponse.json({ profile: next });
}
