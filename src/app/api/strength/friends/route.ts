export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Friends for strength comparisons. A friendship exists only when one member
 * shares their invite link and the other accepts it, so both have agreed to
 * show each other their ratings.
 * GET  ?exercise=bench|overall  me and my friends compared on one lift
 * POST { action: 'code' }            my invite code (created on first use)
 *      { action: 'add', code }       accept someone's invite
 *      { action: 'remove', uid }     end a friendship (both sides)
 */
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { randomBytes } from 'crypto';
import { strengthAuth } from '@/lib/strength/apiAuth';
import { getStrengthConfig, readProfile } from '@/lib/strength/server';
import { rankIndex } from '@/lib/strength/engine';

const MAX_FRIENDS = 100;

export async function GET(req: NextRequest) {
  const a = await strengthAuth(req);
  if ('res' in a) return a.res;
  const cfg = await getStrengthConfig(a.db);
  const exercise = new URL(req.url).searchParams.get('exercise') ?? 'overall';
  if (exercise !== 'overall' && !cfg.exercises[exercise]) return NextResponse.json({ error: 'Unknown exercise' }, { status: 400 });
  const me = await readProfile(a.db, a.uid);
  const uids = [a.uid, ...me.friends.slice(0, MAX_FRIENDS)];
  const since = Date.now() - 30 * 86400000;
  const rows = await Promise.all(uids.map(async (uid) => {
    const [p, r] = await Promise.all([uid === a.uid ? me : readProfile(a.db, uid), a.db.collection('strengthRatings').doc(`${uid}_${exercise}`).get()]);
    const d = r.data();
    const hidden = !d?.best || d.review || d.suspended;
    const score: number | null = hidden ? null : d!.best.score;
    const hist = ((d?.history ?? []) as Array<{ at: number; score: number }>);
    // Improvement over the last 30 days: best now against the best before the window.
    const before = hist.filter((h) => h.at < since).reduce((m, h) => Math.max(m, h.score), 0);
    const gain30 = score !== null && exercise !== 'overall' && before > 0 ? Math.max(0, score - before) : null;
    return { uid, me: uid === a.uid, name: p.name, photo: p.photo, sex: p.sex, band: p.band, score, rank: score === null ? null : rankIndex(score, cfg.ranks), gain30, version: d?.best?.version ?? null };
  }));
  rows.sort((x, y) => (y.score ?? -1) - (x.score ?? -1));
  return NextResponse.json({ rows, version: cfg.version, friendCount: me.friends.length });
}

export async function POST(req: NextRequest) {
  const a = await strengthAuth(req);
  if ('res' in a) return a.res;
  const body = await req.json().catch(() => ({})) as { action?: string; code?: unknown; uid?: unknown };
  const profiles = a.db.collection('strengthProfiles');
  const me = await readProfile(a.db, a.uid);
  if (body.action === 'code') {
    let code = me.friendCode;
    if (!code) { code = randomBytes(6).toString('base64url'); await profiles.doc(a.uid).set({ friendCode: code }, { merge: true }); }
    return NextResponse.json({ code });
  }
  if (body.action === 'add' && typeof body.code === 'string' && /^[A-Za-z0-9_-]{6,16}$/.test(body.code)) {
    const hit = await profiles.where('friendCode', '==', body.code).limit(1).get();
    const other = hit.docs[0];
    if (!other) return NextResponse.json({ error: 'That invite link is not valid any more.' }, { status: 404 });
    if (other.id === a.uid) return NextResponse.json({ error: 'That is your own invite link. Send it to a friend.' }, { status: 400 });
    if (me.friends.length >= MAX_FRIENDS || ((other.data().friends as string[] | undefined)?.length ?? 0) >= MAX_FRIENDS) return NextResponse.json({ error: 'Friend limit reached.' }, { status: 400 });
    const batch = a.db.batch();
    batch.set(profiles.doc(a.uid), { friends: FieldValue.arrayUnion(other.id) }, { merge: true });
    batch.set(other.ref, { friends: FieldValue.arrayUnion(a.uid) }, { merge: true });
    await batch.commit();
    return NextResponse.json({ ok: true, name: other.data().name ?? 'Member' });
  }
  if (body.action === 'remove' && typeof body.uid === 'string') {
    // Only an existing friend can be removed, so this never touches a stranger's profile.
    if (!me.friends.includes(body.uid)) return NextResponse.json({ error: 'That person is not in your friends.' }, { status: 404 });
    const batch = a.db.batch();
    batch.set(profiles.doc(a.uid), { friends: FieldValue.arrayRemove(body.uid) }, { merge: true });
    batch.set(profiles.doc(body.uid), { friends: FieldValue.arrayRemove(a.uid) }, { merge: true });
    await batch.commit();
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: 'Bad request' }, { status: 400 });
}
