export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { verifyAuthedNotTfaPending } from '@/lib/verifyAdmin';
import { rateLimit } from '@/lib/rateLimit';
import { verifyFeatureAccess } from '@/lib/verifyFeatureAccess';
import { dailyView, logTask, undoToday, isDateKey, totalDays, hasLevels, isDailyLevel, levelUpOffer, finishTier, tierRank, LEVEL_TIER, type DailyView, type LevelTier } from '@/lib/challengeDaily';
import { isOpen, payFinish } from '@/lib/challengesServer';
import type { Challenge, DailyRecord } from '@/types';

/**
 * A member's day-by-day progress through a daily challenge.
 *
 *   start    begin the run today (entering the challenge if needed)
 *   task     mark one pack done for today
 *   restart  begin again from day 1, after a failed run
 *   undo     reopen today, for a day marked done by mistake
 *   levelup  move up one level, after a week at the current one
 *   quit     leave the challenge (any kind): the entry is removed, unless a
 *            result is already submitted or the challenge is finished
 *
 * The record lives on the member's entry and is only written here, so a
 * day cannot be ticked from the browser's console. "Today" is the member's
 * own calendar date, sent by the app and accepted only within a day of the
 * server's date, which covers every time zone and nothing more. Finishing
 * the last day pays out on the spot: XP, the badge, the board.
 */
export async function POST(req: NextRequest) {
  const check = await verifyAuthedNotTfaPending(req);
  if ('error' in check) return NextResponse.json({ error: check.error }, { status: check.status });
  const limit = await rateLimit({ scope: 'challenge-daily', key: check.uid, windowMs: 60_000, max: 40 });
  if (!limit.allowed) return NextResponse.json({ error: 'Slow down a moment.' }, { status: 429 });
  const app = getAdminApp();
  if (!app) return NextResponse.json({ error: 'Firebase Admin not configured' }, { status: 500 });

  const body = await req.json().catch(() => null) as { challengeId?: string; action?: string; taskId?: string; amount?: number; today?: string; level?: string } | null;
  const challengeId = typeof body?.challengeId === 'string' ? body.challengeId : '';
  const action = body?.action;
  const today = body?.today;
  if (!challengeId || (action !== 'start' && action !== 'task' && action !== 'restart' && action !== 'undo' && action !== 'levelup' && action !== 'quit')) return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  if (!isDateKey(today)) return NextResponse.json({ error: 'Bad date' }, { status: 400 });
  // Challenges are part of membership (the 'community' gate the screens
  // apply). Leaving stays open to everyone, so a lapsed member can still get out.
  if (action !== 'quit') {
    const access = await verifyFeatureAccess(app, check.uid, 'community', { taste: false });
    if (!access.allowed) return NextResponse.json({ error: access.error }, { status: access.status });
  }
  const drift = Math.abs(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10)) - Date.now());
  if (drift > 2 * 86_400_000) return NextResponse.json({ error: 'Check the date on your phone.' }, { status: 400 });

  const db = getAdminDb(app);
  const chRef = db.collection('challenges').doc(challengeId);
  const entryRef = chRef.collection('entries').doc(check.uid);
  const userRef = db.collection('users').doc(check.uid);

  let out: { daily: DailyRecord; view: DailyView; finished: boolean; xp: number; tier?: LevelTier | null } | null = null;
  let left = false;
  try {
    await db.runTransaction(async (tx) => {
      const [ch, entry, user] = await Promise.all([tx.get(chRef), tx.get(entryRef), tx.get(userRef)]);
      if (!ch.exists) throw new Error('Challenge not found');
      const c = ch.data() as Omit<Challenge, 'id'>, u = user.data() ?? {};
      const e = entry.data();
      // Leaving, for any kind of challenge. A member could enter but had no
      // way out: the rules let only an admin delete an entry. A submitted or
      // finished entry stays, because it is on the board and may have paid XP.
      if (action === 'quit') {
        if (!e) { left = true; return; }
        if (e.status === 'submitted' || e.status === 'verified') throw new Error('Your result is already in, so this entry stays.');
        tx.delete(entryRef);
        if ((c.entryCount ?? 0) > 0) tx.update(chRef, { entryCount: FieldValue.increment(-1) });
        left = true;
        return;
      }
      if (c.kind !== 'daily') throw new Error('This is not a daily challenge.');
      const rec = (e?.daily ?? null) as DailyRecord | null;
      const total = totalDays(c);

      if (action === 'start' || action === 'restart') {
        if (!isOpen(c)) throw new Error('This challenge is not open.');
        const before = dailyView(c, rec, today);
        if (action === 'start' && before.state !== 'none') { out = { daily: rec!, view: before, finished: false, xp: 0 }; return; }
        // The level is chosen at the start; a restart may pick another.
        const level = hasLevels(c) ? (isDailyLevel(body?.level) ? body.level : (rec?.level ?? 'beginner')) : undefined;
        // A finished challenge can be run again, only at a level above the badge already earned.
        const again = action === 'restart' && before.state === 'complete' && !!level && tierRank(LEVEL_TIER[level]) > tierRank(e?.tier as LevelTier | undefined);
        // A run can be restarted while it is going (the member's choice, as on
        // Ripz) or after it failed; a finished one only at a higher level.
        if (action === 'restart' && before.state !== 'failed' && before.state !== 'active' && !again) throw new Error(before.state === 'complete' ? 'Pick a higher level to start again.' : 'Start the challenge first.');
        const daily: DailyRecord = { startedOn: today, log: {}, ...(action === 'restart' ? { restarts: (rec?.restarts ?? 0) + 1 } : {}), ...(level ? { level } : {}) };
        if (e) tx.update(entryRef, { daily, dayReached: 0, status: e.status === 'verified' ? 'verified' : 'entered' });
        else {
          tx.set(entryRef, {
            challengeId, userId: check.uid, displayName: String(u.displayName || 'Athlete').slice(0, 80),
            ...(u.photoURL ? { photoURL: String(u.photoURL) } : {}), status: 'entered', enteredAt: FieldValue.serverTimestamp(), daily, dayReached: 0,
          });
          tx.update(chRef, { entryCount: FieldValue.increment(1) });
        }
        out = { daily, view: dailyView(c, daily, today), finished: false, xp: 0 };
        return;
      }

      if (!rec) throw new Error('Start the challenge first.');
      if (action === 'levelup') {
        const view = dailyView(c, rec, today);
        if (view.state !== 'active') throw new Error('Start the challenge first.');
        const to = levelUpOffer(c, rec, view.day);
        if (!to) throw new Error('You can move up a level after a week at this one.');
        // Days already logged keep their numbers; the next open day uses the new level.
        const since = view.doneToday ? view.day + 1 : view.day;
        const daily: DailyRecord = { ...rec, level: to, levelSince: since, levelFrom: isDailyLevel(rec.level) ? rec.level : 'advanced' };
        tx.update(entryRef, { daily });
        out = { daily, view: dailyView(c, daily, today), finished: false, xp: 0 };
        return;
      }
      if (action === 'undo') {
        const un = undoToday(c, rec, today);
        if ('error' in un) throw new Error(un.error);
        tx.update(entryRef, { daily: un.rec, dayReached: un.view.doneCount });
        out = { daily: un.rec, view: un.view, finished: false, xp: 0 };
        return;
      }
      const taskId = typeof body?.taskId === 'string' ? body.taskId : '';
      const res = logTask(c, rec, today, taskId, Number(body?.amount));
      if ('error' in res) throw new Error(res.error);
      const complete = res.view.state === 'complete';
      const finished = complete && e?.status !== 'verified';
      const tier = complete ? finishTier(c, res.rec, total) : null;
      // A second run at a higher level upgrades the badge; XP is paid once.
      const upgrade = complete && !finished && !!tier && tierRank(tier) > tierRank(e?.tier as LevelTier | undefined);
      tx.update(entryRef, {
        daily: res.rec, dayReached: res.view.doneCount,
        ...(tier && (finished || upgrade) ? { tier } : {}),
        ...(finished ? { status: 'verified', result: `${total} days`, resultValue: total, submittedAt: FieldValue.serverTimestamp(), reviewedAt: FieldValue.serverTimestamp() } : {}),
      });
      let xp = 0;
      if (finished) { xp = payFinish(tx, { chRef, userRef }, challengeId, c, u, `${total} days`, tier).xp; tx.update(chRef, { submissionCount: FieldValue.increment(1) }); }
      else if (upgrade) {
        const badges: { challengeId: string }[] = Array.isArray(u.challengeBadges) ? u.challengeBadges : [];
        tx.set(userRef, { challengeBadges: badges.map((b) => (b.challengeId === challengeId ? { ...b, tier } : b)) }, { merge: true });
      }
      out = { daily: res.rec, view: res.view, finished: finished || upgrade, xp, tier };
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Could not save';
    const known = /not found|not open|not a daily|start|run is over|already|not part|undo|reopened|level|board/i.test(msg);
    if (!known) console.error('[challenges/daily] failed:', err);
    return NextResponse.json({ error: known ? msg : 'Could not save. Try again.' }, { status: known ? 400 : 500 });
  }
  if (left) return NextResponse.json({ ok: true, left: true });
  return NextResponse.json({ ok: true, ...(out as unknown as object) });
}
