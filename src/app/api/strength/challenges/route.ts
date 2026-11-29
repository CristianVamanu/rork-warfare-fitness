export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Strength challenges.
 * GET            challenges I can see (global ones, and my trainer's team ones), each with my entry and the top 10
 * GET ?id=       one challenge with the top 50
 * POST { action: 'join' | 'leave', id }
 *      { action: 'create', title, type, exerciseId, startAt, endAt, team }   admin (global or team) or trainer (team only)
 *      { action: 'delete', id }                                              its creator, or an admin
 */
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { strengthAuth, coachScope } from '@/lib/strength/apiAuth';
import { getStrengthConfig, readProfile } from '@/lib/strength/server';
import { standings, validateChallenge, challengeState, type StrengthChallenge, type ChallengeEntry } from '@/lib/strength/challenges';

/** Awards the top three once a challenge has ended. Runs once, on the first read after the end. */
async function finalize(db: Firestore, c: StrengthChallenge) {
  const ref = db.collection('strengthChallenges').doc(c.id);
  const won = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || s.data()?.finalized) return false;
    tx.update(ref, { finalized: true });
    return true;
  });
  if (!won) return;
  const top = await standings(db, c.id, 3);
  for (let i = 0; i < top.length; i++) {
    await db.collection('strengthProfiles').doc(top[i].uid).set({ challengeBadges: FieldValue.arrayUnion({ id: c.id, title: c.title, place: i + 1, at: c.endAt }) }, { merge: true });
    await db.collection('notifications').add({ userId: top[i].uid, title: 'CHALLENGE FINISHED', body: `You placed ${['1st', '2nd', '3rd'][i]} in ${c.title}.`, type: 'auto_milestone', read: false, createdAt: FieldValue.serverTimestamp(), actionLabel: 'View', actionUrl: '/community/challenges' }).catch(() => {});
  }
}

export async function GET(req: NextRequest) {
  const a = await strengthAuth(req);
  if ('res' in a) return a.res;
  const now = Date.now();
  const user = (await a.db.collection('users').doc(a.uid).get()).data() ?? {};
  const canSee = (c: StrengthChallenge) => !c.teamOf || c.teamOf === a.uid || c.teamOf === user.trainerId || user.role === 'admin';
  const id = new URL(req.url).searchParams.get('id');
  const snap = id ? null : await a.db.collection('strengthChallenges').where('endAt', '>', now - 45 * 86400000).limit(60).get();
  const docs = id ? [await a.db.collection('strengthChallenges').doc(id).get()].filter((d) => d.exists) : snap!.docs;
  const list = docs.map((d) => ({ ...(d.data() as StrengthChallenge), id: d.id })).filter(canSee);
  const out = await Promise.all(list.map(async (c) => {
    const state = challengeState(c, now);
    if (state === 'ended' && !c.finalized) await finalize(a.db, c).catch(() => {});
    const [top, mine, count] = await Promise.all([
      standings(a.db, c.id, id ? 50 : 10),
      a.db.collection('strengthChallenges').doc(c.id).collection('entries').doc(a.uid).get(),
      a.db.collection('strengthChallenges').doc(c.id).collection('entries').count().get(),
    ]);
    const me = mine.exists ? (mine.data() as ChallengeEntry) : null;
    // The set behind the member's best, when their best in the challenge is their best overall.
    let set: { weightKg: number; reps: number } | null = null;
    if (me && c.exerciseId && me.best?.[c.exerciseId]) {
      const b = (await a.db.collection('strengthRatings').doc(`${a.uid}_${c.exerciseId}`).get()).data()?.best;
      if (b && b.score === me.best[c.exerciseId]) set = { weightKg: b.weightKg ?? 0, reps: b.reps ?? 0 };
    }
    return { ...c, state, entrants: count.data().count, top: top.map((e, i) => ({ uid: e.uid, name: e.name, photo: e.photo, value: e.value, place: i + 1, me: e.uid === a.uid })), me: me ? { value: me.value, review: me.review, joinedAt: me.joinedAt, baseline: c.exerciseId ? me.baseline?.[c.exerciseId] ?? null : null, best: me.best ?? {}, rankUps: me.rankUps ?? 0, set } : null, canDelete: c.createdBy === a.uid || user.role === 'admin' };
  }));
  out.sort((x, y) => (x.state === 'live' ? 0 : x.state === 'upcoming' ? 1 : 2) - (y.state === 'live' ? 0 : y.state === 'upcoming' ? 1 : 2) || x.endAt - y.endAt);
  const cfg = await getStrengthConfig(a.db);
  return NextResponse.json({ challenges: out, canCreate: user.role === 'admin' ? 'any' : user.role === 'trainer' ? 'team' : null, lifts: Object.values(cfg.exercises).filter((m) => m.enabled).map((m) => ({ id: m.id, name: m.name })), models: Object.values(cfg.exercises).filter((m) => m.enabled), ranks: cfg.ranks, me: { name: String(user.displayName || 'Member').slice(0, 40), photo: typeof user.photoURL === 'string' ? user.photoURL : null } });
}

export async function POST(req: NextRequest) {
  const a = await strengthAuth(req);
  if ('res' in a) return a.res;
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const col = a.db.collection('strengthChallenges');
  const user = (await a.db.collection('users').doc(a.uid).get()).data() ?? {};
  const now = Date.now();

  if (body.action === 'create') {
    const scope = await coachScope(a.db, a.uid);
    if (scope.role !== 'admin' && scope.role !== 'trainer') return NextResponse.json({ error: 'Only an admin or trainer can create a challenge.' }, { status: 403 });
    const cfg = await getStrengthConfig(a.db);
    const problems = validateChallenge(body, Object.keys(cfg.exercises).filter((k) => cfg.exercises[k].enabled));
    if (problems.length) return NextResponse.json({ error: problems[0], problems }, { status: 400 });
    // A trainer's challenge is always private to their own clients.
    const teamOf = scope.role === 'trainer' || body.team === true ? a.uid : null;
    const needsLift = body.type === 'improvement' || body.type === 'highest';
    const ref = await col.add({ title: String(body.title).trim(), type: body.type, exerciseId: needsLift ? body.exerciseId : null, startAt: Number(body.startAt), endAt: Number(body.endAt), teamOf, createdBy: a.uid, createdAt: now, finalized: false });
    return NextResponse.json({ id: ref.id });
  }

  const id = typeof body.id === 'string' ? body.id : '';
  if (!id) return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  const snap = await col.doc(id).get();
  if (!snap.exists) return NextResponse.json({ error: 'Challenge not found' }, { status: 404 });
  const c = { ...(snap.data() as StrengthChallenge), id };

  if (body.action === 'delete') {
    if (c.createdBy !== a.uid && user.role !== 'admin') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const entries = await col.doc(id).collection('entries').limit(500).get();
    const batch = a.db.batch();
    entries.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(col.doc(id));
    await batch.commit();
    return NextResponse.json({ ok: true });
  }
  if (body.action === 'join') {
    if (c.teamOf && c.teamOf !== a.uid && c.teamOf !== user.trainerId) return NextResponse.json({ error: 'This challenge is private to another team.' }, { status: 403 });
    if (now > c.endAt) return NextResponse.json({ error: 'This challenge has ended.' }, { status: 400 });
    const p = await readProfile(a.db, a.uid);
    if (!p.sex) return NextResponse.json({ error: 'Add your sex and bodyweight to your profile first, so your lifts can be rated.' }, { status: 400 });
    const entry: ChallengeEntry = { uid: a.uid, name: String(user.displayName || p.name).slice(0, 40), photo: typeof user.photoURL === 'string' ? user.photoURL : null, joinedAt: now, baseline: { ...p.bests }, best: {}, rankUps: 0, value: 0, review: false, updatedAt: now };
    const eref = col.doc(id).collection('entries').doc(a.uid);
    if (!(await eref.get()).exists) await eref.set(entry);
    await a.db.collection('strengthProfiles').doc(a.uid).set({ challenges: FieldValue.arrayUnion(id) }, { merge: true });
    return NextResponse.json({ ok: true });
  }
  if (body.action === 'leave') {
    await col.doc(id).collection('entries').doc(a.uid).delete();
    await a.db.collection('strengthProfiles').doc(a.uid).set({ challenges: FieldValue.arrayRemove(id) }, { merge: true });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: 'Bad request' }, { status: 400 });
}
