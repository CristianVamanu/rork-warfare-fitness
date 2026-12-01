export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { verifyAuthedNotTfaPending } from '@/lib/verifyAdmin';
import { rateLimit } from '@/lib/rateLimit';
import { dailyView, isDateKey, hasLevels, isDailyLevel, isTier } from '@/lib/challengeDaily';
import { cleanMediaList, postResultCard } from '@/lib/challengesServer';
import type { Challenge, DailyRecord } from '@/types';

/**
 * Shares a finished day of a daily challenge into the community channel:
 * the challenge card with "Day 12 of 75", plus the member's photo or clip
 * and a line of their own. The day must really be done, and each day can
 * be shared once.
 */
export async function POST(req: NextRequest) {
  const check = await verifyAuthedNotTfaPending(req);
  if ('error' in check) return NextResponse.json({ error: check.error }, { status: check.status });
  const limit = await rateLimit({ scope: 'challenge-share', key: check.uid, windowMs: 60_000, max: 6 });
  if (!limit.allowed) return NextResponse.json({ error: 'Too many posts. Wait a minute.' }, { status: 429 });
  const app = getAdminApp();
  if (!app) return NextResponse.json({ error: 'Firebase Admin not configured' }, { status: 500 });

  const body = await req.json().catch(() => null) as { challengeId?: string; today?: string; note?: string; media?: unknown } | null;
  const challengeId = typeof body?.challengeId === 'string' ? body.challengeId : '';
  if (!challengeId || !isDateKey(body?.today)) return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 2000) : '';
  const media = cleanMediaList(body?.media);

  try {
    const db = getAdminDb(app);
    const chRef = db.collection('challenges').doc(challengeId);
    const entryRef = chRef.collection('entries').doc(check.uid);
    const [ch, entry, user] = await Promise.all([chRef.get(), entryRef.get(), db.collection('users').doc(check.uid).get()]);
    if (!ch.exists || !entry.exists) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const c = ch.data() as Omit<Challenge, 'id'>, e = entry.data()!;
    const view = dailyView(c, (e.daily ?? null) as DailyRecord | null, body!.today as string);
    const finished = view.state === 'complete';
    if (!finished && !view.doneToday) return NextResponse.json({ error: 'Finish today first.' }, { status: 400 });
    const key = finished ? 'done' : String(view.day);
    const shared: string[] = Array.isArray(e.sharedDays) ? e.sharedDays : [];
    if (shared.includes(key)) return NextResponse.json({ error: 'You have already posted this one.' }, { status: 400 });

    const postId = await postResultCard(db, {
      challengeId, challenge: c, uid: check.uid, user: user.data() ?? {},
      line: finished ? `All ${view.total} days done` : `Day ${view.day} of ${view.total}`,
      sub: finished ? 'Challenge complete' : `${view.doneCount} days done`,
      verified: finished, note, media,
      ...(hasLevels(c) && isDailyLevel(e.daily?.level) ? { level: e.daily.level } : {}),
      ...(finished && isTier(e.tier) ? { tier: e.tier } : {}),
    });
    if (!postId) return NextResponse.json({ error: 'There is no challenges channel to post to.' }, { status: 400 });
    await entryRef.update({ sharedDays: [...shared.slice(-120), key] });
    return NextResponse.json({ ok: true, postId });
  } catch (err) {
    console.error('[challenges/share] failed:', err);
    return NextResponse.json({ error: 'Could not post. Try again.' }, { status: 500 });
  }
}
