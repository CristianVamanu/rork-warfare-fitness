/**
 * Auto-notification processor — called hourly by the server's own crontab
 * (installed by deploy.sh). Secured by CRON_SECRET; only that job can call this.
 *
 * Rules processed:
 *   missed_workout  — user hasn't logged a workout in > 1 day and has an active program
 *   streak_reminder — daily motivational nudge for users with a streak > 0
 *   ai_motivation   — AI-generated personalised message (requires OPENAI_API_KEY)
 */

import { NextRequest, NextResponse } from 'next/server';
import { runLeadPass, type LeadSequence, type LeadPassResult } from '@/lib/leadPass';
import { createShadow, type ShadowResult } from '@/lib/hourlyShadow';
import { recordShadowRun } from '@/lib/hourlyShadowReport';
import { signedUpInStoreApp } from '@/lib/membership';
import { Timestamp, FieldValue } from 'firebase-admin/firestore';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import OpenAI from 'openai';
import { chat, textModels } from '@/lib/aiChat';
import { getSecret } from '@/lib/secrets';
import { sendEmail, trialEndingEmailHtml, checkoutRecoveryEmailHtml, marketingEmailHtml, dripEmailHtml } from '@/lib/email';
import { dripDayFor, dripDueNow, sessionSubject } from '@/lib/freePlan';
import { getPublicTrialTerms } from '@/lib/publicBranding';
import { runBroadcasts } from '@/lib/broadcastSender';
import { MOCK_PROGRAMS } from '@/lib/programs';
import { sequenceToggles, resolveSequences, dueStep, daysSince, type SequenceOverrides, elapsedDays } from '@/lib/emailSequences';
import { sendHourOf, type EmailControls } from '@/lib/emailControls';
import { unsubscribeUrl, unsubscribeSecret } from '@/lib/emailUnsubscribe';
import { checkoutRecoveryStep, checkoutRecoverySubject } from '@/lib/checkoutRecovery';
import { checkoutPagePath, parseCheckoutParams } from '@/lib/checkoutMode';
import { timingSafeEqualString } from '@/lib/crypto';
import { isNudgeDue, daysBetween, nudgeCopy, isMissedToday, aiMotivationDue } from '@/lib/nudgeSchedule';
import { getMockProgram, getNextSession } from '@/lib/programs';
import { withHouseSwaps } from '@/lib/houseSwaps';
import type { Program } from '@/types';
import { ripzReminder, type ChallengeRecord } from '@/lib/ripzChallenge';
import { dailyReminder } from '@/lib/challengeDaily';
import type { Challenge, DailyRecord } from '@/types';

async function generateMotivation(userName: string, streak: number): Promise<{ title: string; body: string }> {
  const apiKey = await getSecret('OPENAI_API_KEY');
  if (!apiKey) return {
    title: 'Keep pushing!',
    body: `Hey ${userName}, consistency is the key to results. You've got this!`,
  };
  const openai = new OpenAI({ apiKey, timeout: 30_000, maxRetries: 1 });
  const res = await chat(openai, textModels(), {
    max_tokens: 120,
    temperature: 0.9,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: 'You are a motivational fitness coach. Return JSON: { "title": "short punchy title (max 8 words)", "body": "1-2 sentence motivational message (max 30 words)" }',
      },
      {
        role: 'user',
        content: `Write a motivational fitness notification for ${userName} who has a ${streak}-day streak.`,
      },
    ],
  });
  const parsed = JSON.parse(res.choices[0]?.message?.content ?? '{}');
  return {
    title: parsed.title || 'Keep going!',
    body: parsed.body || `Great work ${userName}! Stay consistent and results will follow.`,
  };
}

export async function POST(req: NextRequest) {
  try {
    // Verify the cron secret so only the server's cron job can trigger this —
    // fails closed if it isn't configured at all, rather than skipping the
    // check entirely, which let anyone unauthenticated trigger a full
    // notification/email sweep over every user, repeatedly.
    const secret = process.env.CRON_SECRET;
    if (!secret) {
      return NextResponse.json({ error: 'Server not configured' }, { status: 503 });
    }
    const auth = req.headers.get('authorization') ?? '';
    if (!timingSafeEqualString(auth, `Bearer ${secret}`)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const app = getAdminApp();
    if (!app) {
      return NextResponse.json({ error: 'Firebase Admin not configured. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY.' }, { status: 500 });
    }
    const db = getAdminDb(app);

    // Load notification config
    const configSnap = await db.doc('config/notifications').get();
    const config = configSnap.data() ?? {};
    const rules: Record<string, boolean> = config.rules ?? {};
    const aiEnabled: boolean = config.aiMotivationEnabled ?? false;
    // Stored by the admin panel's Daily/Weekly toggle and, until now, never
    // read here — so "weekly" sent every day.
    const aiSchedule: 'daily' | 'weekly' | undefined = config.aiMotivationSchedule;

    // The member's program as the app sees it: the seed copy with any admin
    // edits from programs/{id} layered on top — the same merge the client's
    // resolveProgram does, against the admin SDK. One read per program per
    // run, not per member: four hundred members on ten programs is ten
    // reads, cached for the life of this request.
    const programCache = new Map<string, Promise<Program | null>>();
    const resolveProgramForRun = (programId: string): Promise<Program | null> => {
      let p = programCache.get(programId);
      if (!p) {
        p = (async () => {
          const mock = getMockProgram(programId);
          let fsDoc: Partial<Program> | null = null;
          try {
            const snap = await db.collection('programs').doc(programId).get();
            fsDoc = snap.exists ? ({ id: snap.id, ...snap.data() } as Partial<Program>) : null;
          } catch { /* the seed copy alone is still a valid answer */ }
          if (!fsDoc && !mock) return null;
          return withHouseSwaps({
            ...(mock ?? {}),
            ...(fsDoc ?? {}),
            schedule: fsDoc?.schedule?.length ? fsDoc.schedule : mock?.schedule,
            phases: fsDoc?.phases?.length ? fsDoc.phases : mock?.phases,
            exercises: fsDoc?.exercises?.length ? fsDoc.exercises : (mock?.exercises ?? []),
          } as Program);
        })();
        programCache.set(programId, p);
      }
      return p;
    };

    // Load membership config (trial length) + system config (app name) for the trial-ending email
    const membershipCfgSnap = await db.doc('config/membership').get();
    // paidTrialEnabled means there is no free, createdAt-anchored window at
    // all — access comes only from a Stripe subscription. Emailing "your
    // free trial ends in 2 days" to someone who never had one (and was
    // never given one) is both wrong and a support ticket, so the whole
    // block below is skipped in that mode. A paid trial's real conversion
    // warning has to come off Stripe's own trial_end / the
    // customer.subscription.trial_will_end event instead.
    const membershipCfgData = membershipCfgSnap.data();
    // Both Stripe-managed modes must skip this, not just paidTrialEnabled.
    // Under cardUpFrontTrial there is likewise no createdAt-anchored window
    // (isInFreeTrial returns false), so this block would have mailed "your
    // free trial ends in 2 days" to every account on its 5th day regardless
    // of whether they ever had a trial — including people already paying
    // through a Stripe trial, and people who never checked out at all.
    const trialIsStripeRun = membershipCfgData?.paidTrialEnabled === true
      || membershipCfgData?.cardUpFrontTrial === true;
    const trialDays: number = trialIsStripeRun ? 0 : (membershipCfgData?.trialDays ?? 0);
    const systemCfgSnap = await db.doc('system/config').get();
    const appName = (systemCfgSnap.data()?.appName as string) || 'Warfare Fitness';
    // logoUrl lives in the same config document appName came from, so the
    // email header gets the real logo for no extra read.
    const brand = { name: appName, logoUrl: (systemCfgSnap.data()?.logoUrl as string) || null };
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://warfarefitness.com';

    // Marketing sequences. Each is switchable by the admin, and none can
    // send unless an unsubscribe link can be signed — no secret, no
    // marketing mail, by design. See lib/emailSequences.
    const seqToggles = sequenceToggles(systemCfgSnap.data() as { emailSequences?: Record<string, boolean> } | undefined);
    // The admin's edits (system/emailOverrides) laid over the built-in copy;
    // a disabled step is already removed, a disabled sequence has enabled=false.
    const overridesSnap = await db.doc('system/emailOverrides').get();
    const SEQ = resolveSequences((overridesSnap.data() ?? {}) as SequenceOverrides, seqToggles);
    const unsubSecret = unsubscribeSecret();
    /** One counter per step and one log row per send — what the Emails tab shows. */
    const recordSend = async (seq: string, step: string, to: string, ref: { uid?: string; leadId?: string }) => {
      try {
        await Promise.all([
          db.doc('system/emailStats').set({ counts: { [seq]: { [step]: FieldValue.increment(1) } } }, { merge: true }),
          db.collection('emailLog').add({ at: FieldValue.serverTimestamp(), kind: 'sequence', seq, step, to, ...ref }),
        ]);
      } catch { /* a missed count is not a missed email */ }
    };
    const toMs = (v: unknown): number | null => {
      const t = v as { toMillis?: () => number } | undefined;
      return t && typeof t.toMillis === 'function' ? t.toMillis() : null;
    };
    const shadow = createShadow();
    /** One funnel email to a member, stamped so it never repeats. */
    const sendSequenceStep = async (
      u: Record<string, unknown>, seqKey: 'onboardingAbandon' | 'winBack', stepKey: string,
      step: { subject: string; heading: string; paragraphs: string[]; cta: { label: string; path: string } },
      extraStamp: Record<string, unknown> = {},
    ) => {
      const email = u.email as string | undefined;
      if (!email || !unsubSecret) return;
      const unsub = unsubscribeUrl(appUrl, unsubSecret, email, 'user');
      const ok = await sendEmail({
        kind: 'sequence',
        to: email, subject: step.subject, unsubscribeUrl: unsub,
        html: marketingEmailHtml({ brand, appUrl, heading: step.heading, paragraphs: step.paragraphs, cta: step.cta, unsubscribeUrl: unsub, name: (u.displayName as string | undefined)?.split(' ')[0] }),
      });
      if (ok) {
        shadow.act(String(u.id), `sequence_${seqKey}`);
        await db.collection('users').doc(u.id as string).update({ [`emailSeq.${seqKey}.${stepKey}`]: FieldValue.serverTimestamp(), ...extraStamp });
        await recordSend(seqKey, stepKey, email, { uid: u.id as string });
        sent.push(`${seqKey}:${stepKey}:${u.id}`);
      }
    };

    // Users are streamed in pages rather than loaded all at once.
    //
    // `db.collection('users').get()` pulled every user document into this one
    // Node process's memory every hour. At a few thousand members that is tens
    // of megabytes per run on a box also serving requests, and it grows with
    // signups; the array was then walked strictly sequentially, so a forced
    // run (which skips the per-hour filter) took longer than its own HTTP
    // timeout. Paging keeps memory flat, and the work inside each page runs
    // with bounded concurrency below.
    const USER_PAGE_SIZE = 300;
    async function* eachUserPage(): AsyncGenerator<Record<string, unknown>[]> {
      let cursor: FirebaseFirestore.QueryDocumentSnapshot | undefined;
      for (;;) {
        let q = db.collection('users').orderBy('__name__').limit(USER_PAGE_SIZE);
        if (cursor) q = q.startAfter(cursor);
        const snap = await q.get();
        if (snap.empty) return;
        cursor = snap.docs[snap.docs.length - 1];
        yield snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((u) => (u as { role?: string }).role !== 'admin' && !(u as { banned?: boolean }).banned);
        if (snap.size < USER_PAGE_SIZE) return;
      }
    }

    /** Runs `fn` over `items` with at most `n` in flight. */
    async function mapWithConcurrency<T>(items: T[], n: number, fn: (item: T) => Promise<void>) {
      let i = 0;
      await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
        while (i < items.length) {
          const item = items[i++];
          await fn(item);
        }
      }));
    }


    /** Every document a query matches, in id order, a page at a time. */
    async function* eachDoc(q: FirebaseFirestore.Query, pageSize = 500): AsyncGenerator<FirebaseFirestore.QueryDocumentSnapshot> {
      let cursor: FirebaseFirestore.QueryDocumentSnapshot | undefined;
      for (;;) {
        let page = q.orderBy('__name__').limit(pageSize);
        if (cursor) page = page.startAfter(cursor);
        const snap = await page.get();
        if (snap.empty) return;
        for (const d of snap.docs) yield d;
        if (snap.size < pageSize) return;
        cursor = snap.docs[snap.docs.length - 1];
      }
    }

    let usersConsidered = 0;
    let usersWithActiveProgram = 0;
    // Per-user failures were counted nowhere and the run reported ok either
    // way. That matters because the most likely cause is not one bad document
    // but one missing composite index, which fails identically for every user
    // — a totally dead notification system (trial-ending mail included)
    // reporting success every hour.
    let usersFailed = 0;
    let firstFailure: string | null = null;

    // Same-machine, same-process call to /api/push/send — route it through
    // localhost, not the public domain. Going out through DNS -> Cloudflare
    // -> back to this box only adds failure points, and breaks outright if
    // this server's own DNS resolver has a stale cache (this exact bug hit
    // the sibling /api/admin/run-notifications route earlier).
    const baseUrl = process.env.INTERNAL_APP_URL ?? 'http://localhost:3000';
    const cronSecret = process.env.CRON_SECRET;

    const sendPush = async (userId: string, title: string, body: string, url?: string) => {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (cronSecret) headers['Authorization'] = `Bearer ${cronSecret}`;
        await fetch(`${baseUrl}/api/push/send`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ userId, title, body, ...(url ? { url } : {}) }),
          // A self-call: if the app is mid-reload this hangs, and the hourly
          // run stalls on one user's push instead of moving on.
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        // Non-fatal — push delivery failure shouldn't abort notification creation
      }
    };

    const oneDayAgo = Timestamp.fromDate(new Date(Date.now() - 24 * 60 * 60 * 1000));
    const sent: string[] = [];

    // Computes a user's own "today"/"yesterday" date string (YYYY-MM-DD) in
    // their stored timezone (captured at signup), not the server's — a
    // server-timezone-only comparison here previously misjudged which day a
    // logged workout fell on for anyone not in the same timezone as the VPS.
    // Falls back to UTC for pre-existing accounts with no stored timezone.
    const localDateStrFor = (timezone: string | undefined, msAgo: number): string => {
      const date = new Date(Date.now() - msAgo);
      try {
        return new Intl.DateTimeFormat('sv-SE', { timeZone: timezone || 'UTC' }).format(date);
      } catch {
        return new Intl.DateTimeFormat('sv-SE', { timeZone: 'UTC' }).format(date);
      }
    };

    // The cron fires HOURLY (crontab, via deploy.sh) and each run only processes
    // users whose local clock currently reads the target hour — so everyone
    // gets their daily notifications at ~8am THEIR time instead of 8am UTC
    // (which was the middle of the night for US users). Users without a
    // stored timezone resolve as UTC, i.e. exactly the old behavior.
    // Half-hour timezones (e.g. India, UTC+5:30) still match: the :00 cron
    // nearest their 8am reads hour 8 on their clock.
    // The admin picks the hour in Emails; 8am their time by default.
    const TARGET_LOCAL_HOUR = sendHourOf((systemCfgSnap.data() as { emailControls?: EmailControls } | undefined)?.emailControls);
    // Admin "Run Now" (admin/run-notifications) passes ?force=1 — a manual
    // trigger means "process everyone right now", not "only users whose
    // clock happens to read 8am at this moment".
    const force = req.nextUrl.searchParams.get('force') === '1';
    const localHourFor = (timezone: string | undefined): number => {
      try {
        return parseInt(new Intl.DateTimeFormat('en-GB', { timeZone: timezone || 'UTC', hour: 'numeric', hour12: false }).format(new Date()), 10);
      } catch {
        return new Date().getUTCHours();
      }
    };
    // Daily challenges (75 Hard and the like): who is part-way through
    // which one. Read once here, not per member: the record lives on the
    // challenge's entries, not on the user document.
    const dailyRuns = new Map<string, { id: string; challenge: Omit<Challenge, 'id'>; rec: DailyRecord }[]>();
    try {
      const liveDaily = await db.collection('challenges').where('status', '==', 'live').get();
      for (const ch of liveDaily.docs) {
        const c = ch.data() as Omit<Challenge, 'id'>;
        if (c.kind !== 'daily') continue;
        const entries = await ch.ref.collection('entries').where('status', '==', 'entered').get();
        for (const e of entries.docs) {
          const rec = e.data().daily as DailyRecord | undefined;
          if (!rec) continue;
          dailyRuns.set(e.id, [...(dailyRuns.get(e.id) ?? []), { id: ch.id, challenge: c, rec }]);
        }
      }
    } catch (err) {
      console.error('[notifications/process] loading daily challenges failed:', err);
    }

    // Weekly recap fires once a week (Sunday, same target hour as the daily
    // rules) rather than running as its own separate cron/route — reuses the
    // exact same per-user timezone gating already proven working here
    // instead of standing up new schedule infrastructure for one rule.
    const localDayFor = (timezone: string | undefined): number => {
      try {
        const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone || 'UTC', weekday: 'short' }).format(new Date());
        return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts);
      } catch {
        return new Date().getUTCDay();
      }
    };
    // Monday: the coach report (/api/ai/weekly-report) covers the full
    // Monday-Sunday week just ended, and this push announces it.
    const WEEKLY_RECAP_DAY = 1; // Monday

    // Identity-based framing — onboarding captures the user's actual goal
    // and it's never referenced again anywhere after that. Quoting it back
    // ("people building muscle don't skip Tuesday") sustains habits better
    // than a generic "champ" placeholder, since it's identity-based rather
    // than outcome-based motivation.
    const IDENTITY_LABEL: Record<string, string> = {
      'lose-fat': 'People cutting fat',
      'build-muscle': 'People building muscle',
      recomposition: 'People recomping',
      strength: 'Strength athletes',
    };
    const identityFor = (fitnessGoal: string | undefined) => IDENTITY_LABEL[fitnessGoal ?? ''] ?? 'Champions';

    for await (const page of eachUserPage()) {
      usersConsidered += page.length;
      usersWithActiveProgram += page.filter((u) => (u as { activeProgram?: unknown }).activeProgram).length;
      // Six at a time. Each user's work is mostly waiting — an OpenAI call, a
      // couple of Firestore queries, a push — so serialising them meant a
      // forced run over the whole member base took minutes of pure latency.
      // Kept low deliberately: this shares a box with live traffic, and the
      // OpenAI calls inside are rate-limited upstream.
      await mapWithConcurrency(page, 6, async (user) => {
      const u = user as any;
      // Shadow only: records why a narrower selection would have read this
      // user. Changes nothing about what follows (lib/hourlyShadow).
      shadow.see(u, { atSendHour: localHourFor(u.timezone) === TARGET_LOCAL_HOUR, inDailyChallenge: dailyRuns.has(u.id) });

      // Abandoned checkout — runs every hour for everyone, ahead of the 8am
      // gate below, because its timing is "a few hours after they left the
      // checkout", not "at breakfast". checkoutRecoveryDue is what keeps it
      // to one email per checkout start; the stamp below is what it reads.
      const recoveryStep = checkoutRecoveryStep(u);
      if (recoveryStep) {
        try {
          const intent = u.checkoutIntent;
          const ok = await sendEmail({
            kind: 'checkoutRecovery',
            to: u.email,
            subject: checkoutRecoverySubject(intent.planName, recoveryStep),
            html: checkoutRecoveryEmailHtml({
              name: u.displayName?.split(' ')[0] || 'there',
              planName: intent.planName,
              amountLabel: intent.amountLabel ?? 'the plan price',
              trialLabel: intent.trialLabel ?? null,
              resumeUrl: `${appUrl}${checkoutPagePath(intent.planId, parseCheckoutParams((k) => (k === 'months' ? String(intent.months ?? 1) : null)).months)}`,
              brand,
              step: recoveryStep,
            }),
          });
          if (ok) {
            const flag = recoveryStep === 'followup' ? 'checkoutRecoveryFollowupSentAt' : 'checkoutRecoveryEmailSentAt';
            shadow.act(String(u.id), 'checkout_recovery');
            await db.collection('users').doc(u.id).update({ [flag]: Timestamp.now() });
            sent.push(`checkout_recovery_${recoveryStep}:${u.id}`);
          }
        } catch (err) {
          usersFailed++;
          firstFailure ??= err instanceof Error ? err.message : String(err);
          console.error(`[notifications/process] checkout recovery failed for ${u.id}:`, err);
        }
      }

      // 30-day Ripz challenge: an evening nudge when today's pack has not been
      // logged. Ahead of the morning gate below because its hour is its own
      // (early evening, the member's time): a morning reminder for a thing
      // with a midnight deadline is forgotten by lunch. ripzReminder decides
      // everything, including once-a-day; the stamp is what it reads back.
      // On unless the admin switches the rule off.
      if (rules['ripz_challenge'] !== false && u.ripzChallenge) {
        try {
          const ripzToday = localDateStrFor(u.timezone, 0);
          const nudge = ripzReminder({ rec: u.ripzChallenge as ChallengeRecord, today: ripzToday, localHour: localHourFor(u.timezone), lastSent: u.lastRipzReminderDate });
          if (nudge) {
            await db.collection('notifications').add({
              userId: u.id, trainerId: u.trainerId ?? null,
              title: nudge.title, body: nudge.body, type: 'auto_ripz_challenge', actionUrl: '/ripz/challenge', actionLabel: 'Open my pack',
              read: false, createdAt: Timestamp.now(),
            });
            shadow.act(String(u.id), 'ripz_challenge');
            await db.collection('users').doc(u.id).update({ lastRipzReminderDate: ripzToday });
            await sendPush(u.id, nudge.title, nudge.body, '/ripz/challenge');
            sent.push(`ripz_challenge:${u.id}`);
          }
        } catch (err) {
          usersFailed++;
          firstFailure ??= err instanceof Error ? err.message : String(err);
          console.error(`[notifications/process] ripz reminder failed for ${u.id}:`, err);
        }
      }

      // Daily challenges: the same evening nudge, for the first one whose
      // day is still open. One a day however many challenges are running.
      if (rules['daily_challenge'] !== false && dailyRuns.has(u.id)) {
        try {
          const chToday = localDateStrFor(u.timezone, 0);
          for (const run of dailyRuns.get(u.id)!) {
            const nudge = dailyReminder({ challenge: run.challenge, rec: run.rec, today: chToday, localHour: localHourFor(u.timezone), lastSent: u.lastChallengeReminderDate });
            if (!nudge) continue;
            const url = `/community/challenges/${run.id}`;
            await db.collection('notifications').add({
              userId: u.id, trainerId: u.trainerId ?? null,
              title: nudge.title, body: nudge.body, type: 'auto_daily_challenge', actionUrl: url, actionLabel: 'Open today',
              read: false, createdAt: Timestamp.now(),
            });
            shadow.act(String(u.id), 'daily_challenge');
            await db.collection('users').doc(u.id).update({ lastChallengeReminderDate: chToday });
            await sendPush(u.id, nudge.title, nudge.body, url);
            sent.push(`daily_challenge:${u.id}`);
            break;
          }
        } catch (err) {
          usersFailed++;
          firstFailure ??= err instanceof Error ? err.message : String(err);
          console.error(`[notifications/process] daily challenge reminder failed for ${u.id}:`, err);
        }
      }

      // Not this user's notification hour yet (or already past) — every
      // rule below sends at most once per matching run, so gating the whole
      // block per-hour is also what stops the hourly cron from sending the
      // same reminders 24× a day.
      if (!force && localHourFor(u.timezone) !== TARGET_LOCAL_HOUR) return;
      const today = localDateStrFor(u.timezone, 0);
      const yesterday = localDateStrFor(u.timezone, 86_400_000);

      try {
        // Rule: missed_workout
        // NOTE: workouts are logged as `events` docs (type=WORKOUT_COMPLETED)
        // in the current architecture, not the legacy `workoutLogs`
        // collection, which nothing writes to anymore. Query by userId+type
        // only (equality-only — no composite index needed) and filter the
        // 24h window client-side, since Firestore compound equality+range
        // queries on different fields require a manually-deployed index.
        // 'Any event within the last 24h' only needs the single most recent
        // one, not the user's entire workout history — an unbounded query
        // here scaled linearly with each user's lifetime event count on
        // every single cron run, with no cap on cost/latency as it grows.
        if (rules['missed_workout'] && u.activeProgram && u.lastAutoMissedWorkoutDate !== today) {
          const eventsSnap = await db.collection('events')
            .where('userId', '==', u.id)
            .where('type', '==', 'WORKOUT_COMPLETED')
            .orderBy('createdAt', 'desc')
            .limit(1)
            .get();
          const hasWorkoutEventInWindow = eventsSnap.docs.some((d) => {
            const createdAt = d.data().createdAt as FirebaseFirestore.Timestamp | undefined;
            return createdAt && createdAt.toMillis() >= oneDayAgo.toMillis();
          });
          const lastWorkoutDate = u.statsCache?.lastWorkoutDate as string | undefined;

          // Is the slot due today a rest day? Decided by the same function
          // the dashboard card uses, on the same program and pointer, so a
          // member is never told they skipped on a morning the app itself
          // is showing them "Rest day". Resolution failing (deleted program,
          // bad data) falls through to "not rest" — the old behaviour —
          // rather than silencing the rule.
          let nextSlotIsRest = false;
          try {
            const program = await resolveProgramForRun(u.activeProgram.programId);
            if (program) {
              const lastCompleted: number = typeof u.activeProgram.lastCompletedDayIndex === 'number'
                ? u.activeProgram.lastCompletedDayIndex
                : ((u.activeProgram.completedWorkouts ?? 0) > 0 ? u.activeProgram.completedWorkouts - 1 : -1);
              // `today` is already in the member's own timezone (computed
              // above for the nudge dedupe) — the server's clock is not.
              nextSlotIsRest = getNextSession(program, lastCompleted, lastWorkoutDate, today)?.isRestToday === true;
            }
          } catch { /* treated as a training day */ }

          const missed = isMissedToday({ today, yesterday, lastWorkoutDate, hasWorkoutEventInWindow, nextSlotIsRest });
          const hasRecentWorkout = hasWorkoutEventInWindow || lastWorkoutDate === today || lastWorkoutDate === yesterday;
          // Three outcomes. Trained recently: clear the count. Missed a
          // training day: maybe remind, per the schedule. Rest day with no
          // recent training: neither — not a miss, not a return, the count
          // stays where it is.
          if (hasRecentWorkout) {
            // Back training. Clear the reminder count so the next lapse
            // starts gently again — without this, someone who came back for
            // a fortnight and slipped once would be greeted with reminder
            // number five. Only written when there is something to clear.
            //
            // The date of the last reminder goes too. Left in place, the next
            // lapse would read as "a date but no count" — the legacy-account
            // case below — and start at reminder two with a two-day gap,
            // skipping the gentle first one. A genuine return is a clean slate.
            if ((u.missedWorkoutNudges ?? 0) > 0 || u.lastAutoMissedWorkoutDate) {
              shadow.act(String(u.id), 'missed_workout_reset');
              await db.collection('users').doc(u.id).update({
                missedWorkoutNudges: 0,
                lastAutoMissedWorkoutDate: FieldValue.delete(),
              });
            }
          } else if (missed) {
            // Reminders back off — see nudgeSchedule.ts. This used to send
            // every single morning, which is the "same notification every
            // day" that was reported. The count of reminders since the last
            // workout and the date of the previous one decide whether today
            // is a sending day; the copy is chosen by the count so no two
            // in a row read the same.
            const nudgesSent: number = u.missedWorkoutNudges ?? 0;
            const lastNudge = u.lastAutoMissedWorkoutDate as string | undefined;
            const daysSinceLastNudge = lastNudge && /^\d{4}-\d{2}-\d{2}$/.test(lastNudge) ? daysBetween(lastNudge, today) : null;
            // Pre-existing accounts have a lastAutoMissedWorkoutDate from the
            // old daily rule but no count. Treating them as "one sent" puts
            // them straight onto the two-day gap instead of restarting the
            // sequence from the top the morning this deploys.
            const effectiveSent = nudgesSent === 0 && daysSinceLastNudge !== null ? 1 : nudgesSent;
            if (isNudgeDue(effectiveSent, daysSinceLastNudge)) {
              const daysSinceWorkout = lastWorkoutDate && /^\d{4}-\d{2}-\d{2}$/.test(lastWorkoutDate) ? daysBetween(lastWorkoutDate, today) : null;
              const { title, body } = nudgeCopy({
                nudgesSent: effectiveSent,
                daysSinceWorkout,
                totalWorkouts: u.statsCache?.totalWorkouts ?? 0,
                identity: identityFor(u.fitnessGoal),
                programName: u.activeProgram.programName,
              });
              await db.collection('notifications').add({
                userId: u.id, trainerId: u.trainerId ?? null,
                title, body, type: 'auto_missed_workout', read: false, createdAt: Timestamp.now(),
              });
              shadow.act(String(u.id), 'missed_workout');
              await db.collection('users').doc(u.id).update({
                lastAutoMissedWorkoutDate: today,
                missedWorkoutNudges: effectiveSent + 1,
              });
              await sendPush(u.id, title, body);
              sent.push(`missed_workout:${u.id}`);
            }
          }
        }

        // Rule: streak_reminder
        // `stats.streak` only updates when a workout is completed, so a
        // user who stopped training days ago still has a stale positive
        // number sitting in the cache — gate this on their last workout
        // actually being today or yesterday, or this congratulates people
        // on a streak that's already dead.
        if (rules['streak_reminder'] && u.lastAutoStreakDate !== today) {
          const streak = u.statsCache?.streak ?? u.stats?.streak ?? 0;
          const lastWorkoutDate = u.statsCache?.lastWorkoutDate as string | undefined;
          const streakLive = lastWorkoutDate === today || lastWorkoutDate === yesterday;
          if (streak > 0 && streakLive) {
            const title = `🔥 ${streak}-day streak!`;
            const body = `${identityFor(u.fitnessGoal)} keep showing up. Don't stop now, ${u.displayName ?? 'champ'}.`;
            await db.collection('notifications').add({
              userId: u.id, trainerId: u.trainerId ?? null,
              title, body, type: 'auto_streak', read: false, createdAt: Timestamp.now(),
            });
            shadow.act(String(u.id), 'streak');
            await db.collection('users').doc(u.id).update({ lastAutoStreakDate: today });
            await sendPush(u.id, title, body);
            sent.push(`streak:${u.id}`);
          }
        }

        // Rule: weekly_recap — a "highlight reel" of the week's wins
        // (workouts, volume, streak) delivered on a fixed cadence. Variable-
        // reward digests like this are a proven re-engagement trigger, and
        // everything it needs (a week-bounded events query + statsCache) is
        // already exactly the data the other rules above use.
        if (rules['weekly_recap'] && u.lastAutoWeeklyRecapDate !== today && (force || localDayFor(u.timezone) === WEEKLY_RECAP_DAY)) {
          const weekAgoTs = Timestamp.fromDate(new Date(Date.now() - 7 * 24 * 60 * 60 * 1000));
          // Bounded — nobody realistically logs more than 100 workouts in a
          // single week, and this used to fetch a user's ENTIRE lifetime
          // WORKOUT_COMPLETED history just to filter down to the last 7 days.
          const weekEventsSnap = await db.collection('events')
            .where('userId', '==', u.id)
            .where('type', '==', 'WORKOUT_COMPLETED')
            .orderBy('createdAt', 'desc')
            .limit(100)
            .get();
          const weekWorkouts = weekEventsSnap.docs.filter((d) => {
            const createdAt = d.data().createdAt as FirebaseFirestore.Timestamp | undefined;
            return createdAt && createdAt.toMillis() >= weekAgoTs.toMillis();
          });
          if (weekWorkouts.length > 0) {
            const weekVolume = weekWorkouts.reduce((sum, d) => sum + (Number(d.data().payload?.totalWeightLifted) || 0), 0);
            const streak = u.statsCache?.streak ?? u.stats?.streak ?? 0;
            const title = `📊 Your week: ${weekWorkouts.length} session${weekWorkouts.length !== 1 ? 's' : ''} down`;
            const volumePhrase = weekVolume > 0 ? `, ${Math.round(weekVolume).toLocaleString()}kg moved` : '';
            const streakPhrase = streak > 0 ? `, ${streak}-day streak held` : '';
            const body = `${weekWorkouts.length} workout${weekWorkouts.length !== 1 ? 's' : ''}${volumePhrase}${streakPhrase}. Your coach report is ready: open the app to see what to change this week.`;
            await db.collection('notifications').add({
              userId: u.id, trainerId: u.trainerId ?? null,
              title, body, type: 'auto_weekly_recap', read: false, createdAt: Timestamp.now(),
            });
            shadow.act(String(u.id), 'weekly_recap');
            await db.collection('users').doc(u.id).update({ lastAutoWeeklyRecapDate: today });
            await sendPush(u.id, title, body);
            sent.push(`weekly_recap:${u.id}`);
          }
        }

        // Rule: ai_motivation
        // Only when nothing else spoke to this member today. It used to fire
        // for everyone, every day, on top of the streak and missed-workout
        // rules — so an active member got "🔥 5-day streak, don't stop now"
        // and "Keep pushing!" back to back at 8am, and a lapsed one got
        // "Don't break the chain" and "Keep going" together. Two motivational
        // pushes a day is nagging; this makes it the filler for quiet days.
        // It also stops one OpenAI call per member per day for the majority
        // who already got a rule-based message.
        const alreadyNudged = sent.some((entry) => entry.endsWith(`:${u.id}`));
        if (aiEnabled && !alreadyNudged && u.lastAutoAiMotivationDate !== today
          && aiMotivationDue(aiSchedule, localDayFor(u.timezone), force)) {
          const streak = u.statsCache?.streak ?? u.stats?.streak ?? 0;
          const msg = await generateMotivation(u.displayName ?? 'champ', streak);
          await db.collection('notifications').add({
            userId: u.id, trainerId: u.trainerId ?? null,
            title: msg.title, body: msg.body, type: 'ai_motivation', read: false, createdAt: Timestamp.now(),
          });
          shadow.act(String(u.id), 'ai_motivation');
          await db.collection('users').doc(u.id).update({ lastAutoAiMotivationDate: today });
          await sendPush(u.id, msg.title, msg.body);
          sent.push(`ai_motivation:${u.id}`);
        }

        // Trial-ending email — fires once, exactly 2 days before the free trial expires
        if (trialDays > 0 && u.membership?.status !== 'active' && u.email && u.createdAt && !signedUpInStoreApp(u.signupPlatform)) {
          const createdAtMs = (u.createdAt as FirebaseFirestore.Timestamp).toMillis();
          const trialEndsMs = createdAtMs + trialDays * 24 * 60 * 60 * 1000;
          const daysLeft = Math.ceil((trialEndsMs - Date.now()) / (24 * 60 * 60 * 1000));
          if (daysLeft === 2) {
            const sentFlag = 'trialEndingEmailSent';
            if (!u[sentFlag]) {
              const ok = await sendEmail({
                kind: 'trialEnding',
                to: u.email,
                subject: `Your free trial ends in ${daysLeft} days`,
                html: trialEndingEmailHtml(u.displayName?.split(' ')[0] || 'there', daysLeft, brand, appUrl),
              });
              if (ok) {
                shadow.act(String(u.id), 'trial_ending');
                await db.collection('users').doc(u.id).update({ [sentFlag]: true });
                sent.push(`trial_ending:${u.id}`);
              }
            }
          }
        }

        // ── Funnel: account with no first workout / member gone quiet ──────
        // Both gated on marketing consent (missing = allowed; any unsubscribe
        // link or the Settings toggle sets it false) and on the admin switch.
        const marketingOk = (u as { emailPrefs?: { marketing?: boolean } }).emailPrefs?.marketing !== false;
        if (marketingOk && unsubSecret && u.email) {
          const seqState = ((u as { emailSeq?: Record<string, Record<string, unknown>> }).emailSeq) ?? {};
          const totalWorkouts = Number((u as { statsCache?: { totalWorkouts?: number } }).statsCache?.totalWorkouts ?? 0);
          const createdMs = toMs(u.createdAt);
          const lastActiveMs = toMs(u.lastActive) ?? createdMs;

          if (SEQ.onboardingAbandon.enabled && totalWorkouts === 0 && createdMs !== null) {
            const step = dueStep(SEQ.onboardingAbandon, daysSince(createdMs, Date.now()), seqState.onboardingAbandon);
            if (step) await sendSequenceStep(u, 'onboardingAbandon', step.key, step);
          }

          // Win-back is anchored to the last activity. When they come back,
          // lastActive moves, the anchor no longer matches, and the stamps
          // reset — so a member who lapses twice is nudged gently twice,
          // not silently never again.
          const isMember = (u as { membership?: { status?: string } }).membership?.status === 'active';
          if (SEQ.winBack.enabled && isMember && totalWorkouts > 0 && lastActiveMs !== null) {
            const wb = (seqState.winBack ?? {}) as Record<string, unknown> & { anchor?: number };
            const fresh = wb.anchor === lastActiveMs ? wb : {};
            const step = dueStep(SEQ.winBack, daysSince(lastActiveMs, Date.now()), fresh);
            if (step) {
              // A reset replaces the whole map first, in its own write: one
              // update() may not touch both `emailSeq.winBack` and a child
              // path beneath it. The stamp then lands as a sibling write.
              if (wb.anchor !== lastActiveMs) {
                shadow.act(String(u.id), 'win_back_anchor');
                await db.collection('users').doc(u.id as string).update({ 'emailSeq.winBack': { anchor: lastActiveMs } });
              }
              await sendSequenceStep(u, 'winBack', step.key, step);
            }
          }
        }
      } catch (err) {
        // Non-fatal per-user — one bad doc/user shouldn't abort the whole batch
        usersFailed++;
        firstFailure ??= err instanceof Error ? err.message : String(err);
        console.error(`[notifications/process] Failed for user ${u.id}:`, err);
      }
      });
    }

    // ── Shadow result: would a narrower selection have been enough? ───────
    // A forced run processes everyone regardless of the hour, so there is
    // nothing to compare. Nothing here can fail the run or send anything.
    let shadowOut: (Omit<ShadowResult, 'missed'> & { missed: number }) | { skipped: 'forced run' } = { skipped: 'forced run' };
    if (!force) {
      try {
        const r = shadow.result();
        shadowOut = { ...r, missed: r.missed.length };
        for (const m of r.missed) console.error(`[notifications/process] SHADOW DISCREPANCY: acted on ${m.id} (${m.what.join(', ')}) but the proposed selection would not have read them`);
        await recordShadowRun(db, r);
      } catch (err) {
        console.error('[notifications/process] shadow report failed:', err instanceof Error ? err.message : err);
      }
    }

    let leadPass: LeadPassResult | null = null;
    // ── Funnel: standards-test leads who ticked "send me tips" ─────────────
    // Leads are not users: consent lives on the lead row (marketingOptIn,
    // with a timestamp, because "prove they opted in" is the whole question
    // if it is ever asked) and any unsubscribe link flips it false.
    // The three lead sequences below share ONE paged read of the opted-in leads
    // (lib/leadPass): each acts on its own `source`, so the list was being read
    // three times for no reason.
    const leadTipsFor = async (d: FirebaseFirestore.QueryDocumentSnapshot): Promise<void> => {
      if (!unsubSecret) return; // only ever called with it set (see the pass below)
      const lead = d.data() as { email?: string; source?: string; createdAt?: unknown; emailSeq?: Record<string, unknown> };
      if (lead.source !== 'standards' || !lead.email) return;
      const createdMs = toMs(lead.createdAt);
      if (createdMs === null) return;
      const step = dueStep(SEQ.leadTips, daysSince(createdMs, Date.now()), lead.emailSeq);
      if (!step) return;
      // Converted since? Then the member sequences own them; stop here
      // and stamp the whole sequence done so this lookup never repeats.
      const asUser = await db.collection('users').where('email', '==', lead.email).limit(1).get();
      if (!asUser.empty) {
        await d.ref.update({ emailSeq: Object.fromEntries(SEQ.leadTips.steps.map((s) => [s.key, 'converted'])) });
        return;
      }
      const unsub = unsubscribeUrl(appUrl, unsubSecret, lead.email, 'lead');
      const ok = await sendEmail({
        kind: 'sequence',
        to: lead.email, subject: step.subject, unsubscribeUrl: unsub,
        html: marketingEmailHtml({ brand, appUrl, heading: step.heading, paragraphs: step.paragraphs, cta: step.cta, unsubscribeUrl: unsub }),
      });
      if (ok) {
        await d.ref.update({ [`emailSeq.${step.key}`]: FieldValue.serverTimestamp() });
        await recordSend('leadTips', step.key, lead.email, { leadId: d.id });
        sent.push(`leadTips:${step.key}:${d.id}`);
      }
    };

    // ── Funnel: quiz finished, email left with consent, no account ────────
    // The highest-intent leads there are: thirteen answers in, stopped at
    // the price. Same consent and unsubscribe rules as the standards leads;
    // the first step goes out within the hour, so this runs hourly.
    const quizAbandonFor = async (d: FirebaseFirestore.QueryDocumentSnapshot): Promise<void> => {
      if (!unsubSecret) return; // only ever called with it set (see the pass below)
      const lead = d.data() as { email?: string; source?: string; createdAt?: unknown; emailSeq?: Record<string, unknown> };
      if (lead.source !== 'onboarding' || !lead.email) return;
      const createdMs = toMs(lead.createdAt);
      if (createdMs === null) return;
      const step = dueStep(SEQ.quizAbandon, elapsedDays(createdMs, Date.now()), lead.emailSeq);
      if (!step) return;
      const asUser = await db.collection('users').where('email', '==', lead.email).limit(1).get();
      if (!asUser.empty) {
        await d.ref.update({ emailSeq: Object.fromEntries(SEQ.quizAbandon.steps.map((s) => [s.key, 'converted'])) });
        return;
      }
      const unsub = unsubscribeUrl(appUrl, unsubSecret, lead.email, 'lead');
      const ok = await sendEmail({
        kind: 'sequence',
        to: lead.email, subject: step.subject, unsubscribeUrl: unsub,
        html: marketingEmailHtml({ brand, appUrl, heading: step.heading, paragraphs: step.paragraphs, cta: step.cta, unsubscribeUrl: unsub }),
      });
      if (ok) {
        await d.ref.update({ [`emailSeq.${step.key}`]: FieldValue.serverTimestamp() });
        await recordSend('quizAbandon', step.key, lead.email, { leadId: d.id });
        sent.push(`quizAbandon:${step.key}:${d.id}`);
      }
    };

    // ── Free-plan follow-up: tips and the offer, after the last session ───
    // Only to leads who ticked the box — the sessions were the service they
    // asked for; anything after them is marketing and needs the consent. The
    // trigger is the end of the drip (dripDoneAt), not the signup, so "after
    // the 7 days" on the page is what happens.
    const freePlanFollowUpFor = async (d: FirebaseFirestore.QueryDocumentSnapshot): Promise<void> => {
      if (!unsubSecret) return; // only ever called with it set (see the pass below)
      const lead = d.data() as { email?: string; source?: string; dripActive?: boolean; dripDoneAt?: unknown; emailSeq?: Record<string, unknown> };
      if (lead.source !== 'free-plan' || !lead.email || lead.dripActive === true) return;
      const doneMs = toMs(lead.dripDoneAt);
      if (doneMs === null) return;
      // A lead whose plan ended weeks before this sequence existed is not
      // sent three catch-up emails on three consecutive hours.
      const since = daysSince(doneMs, Date.now());
      if (since > 21) return;
      const step = dueStep(SEQ.freePlanFollowUp, since, lead.emailSeq);
      if (!step) return;
      const asUser = await db.collection('users').where('email', '==', lead.email).limit(1).get();
      if (!asUser.empty) {
        await d.ref.update({ emailSeq: Object.fromEntries(SEQ.freePlanFollowUp.steps.map((s) => [s.key, 'converted'])) });
        return;
      }
      const unsub = unsubscribeUrl(appUrl, unsubSecret, lead.email, 'lead');
      const ok = await sendEmail({
        kind: 'sequence',
        to: lead.email, subject: step.subject, unsubscribeUrl: unsub,
        html: marketingEmailHtml({ brand, appUrl, heading: step.heading, paragraphs: step.paragraphs, cta: step.cta, unsubscribeUrl: unsub }),
      });
      if (ok) {
        await d.ref.update({ [`emailSeq.${step.key}`]: FieldValue.serverTimestamp() });
        await recordSend('freePlanFollowUp', step.key, lead.email, { leadId: d.id });
        sent.push(`freePlanFollowUp:${step.key}:${d.id}`);
      }
    };

    if (unsubSecret) {
      const sequences: LeadSequence<FirebaseFirestore.QueryDocumentSnapshot>[] = [
        ...(SEQ.leadTips.enabled ? [{ source: 'standards', label: 'lead sequence failed', run: leadTipsFor }] : []),
        ...(SEQ.quizAbandon.enabled ? [{ source: 'onboarding', label: 'quiz-abandon sequence failed', run: quizAbandonFor }] : []),
        ...(SEQ.freePlanFollowUp.enabled ? [{ source: 'free-plan', label: 'free-plan follow-up failed', run: freePlanFollowUpFor }] : []),
      ];
      try {
        // Paged (eachDoc): the first version read at most 500 leads, so past
        // that number every later signup silently never received a step.
        leadPass = await runLeadPass(
          eachDoc(db.collection('landingLeads').where('marketingOptIn', '==', true)),
          (d) => d.data().source,
          sequences,
          (label, err) => console.error(`[notifications/process] ${label}:`, err instanceof Error ? err.message : err),
        );
      } catch (err) {
        console.error('[notifications/process] reading the leads failed:', err instanceof Error ? err.message : err);
      }
    }

    // ── Free-plan drip: one session a day to each running lead ─────────────
    if (unsubSecret) {
      try {
        // The live trial terms, read once per run: every email in the drip
        // names the same offer as the site does right now.
        const offer = await getPublicTrialTerms();
        // Paged, for the same reason as the lead sequence above.
        const programCache = new Map<string, Program | null>();
        const loadProgram = async (id: string): Promise<Program | null> => {
          if (programCache.has(id)) return programCache.get(id)!;
          const snap = await db.collection('programs').doc(id).get();
          const raw = (snap.exists ? { id: snap.id, ...snap.data() } : MOCK_PROGRAMS.find((m) => m.id === id) ?? null) as Program | null;
          const p = raw && withHouseSwaps(raw);
          programCache.set(id, p);
          return p;
        };
        for await (const d of eachDoc(db.collection('landingLeads').where('dripActive', '==', true))) {
          const lead = d.data() as { email?: string; programId?: string; dripDays?: number; createdAt?: unknown; drip?: Record<string, unknown>; timezone?: string };
          const createdMs = toMs(lead.createdAt);
          if (!lead.email || !lead.programId || createdMs === null) { await d.ref.update({ dripActive: false }); continue; }
          const total = Number(lead.dripDays) || 7;
          // In the morning, their morning: the lead's browser timezone from
          // signup, UTC for leads from before it was stored.
          const dayN = dripDueNow({ elapsedDays: elapsedDays(createdMs, Date.now()), sent: lead.drip, totalDays: total, atSendHour: localHourFor(lead.timezone) === TARGET_LOCAL_HOUR, force });
          if (!dayN) continue;
          const program = await loadProgram(lead.programId);
          const dd = program ? dripDayFor(program, dayN) : null;
          if (!program || !dd) { await d.ref.update({ dripActive: false, dripStoppedReason: 'program-unavailable' }); continue; }
          const unsub = unsubscribeUrl(appUrl, unsubSecret, lead.email, 'lead');
          const ok = await sendEmail({
            kind: 'freePlanDrip',
            to: lead.email,
            subject: sessionSubject(program.name, dayN, total, dd.day),
            unsubscribeUrl: unsub,
            html: dripEmailHtml({ brand, appUrl, program, dayNumber: dayN, totalDays: total, session: dd.day, unsubscribeUrl: unsub, offer }),
          });
          if (ok) {
            const isLast = dayN >= total;
            await d.ref.update({ [`drip.d${dayN}`]: FieldValue.serverTimestamp(), ...(isLast ? { dripActive: false, dripDoneAt: FieldValue.serverTimestamp() } : {}) });
            await recordSend('drip', `d${dayN}`, lead.email, { leadId: d.id });
            sent.push(`drip:d${dayN}:${d.id}`);
          }
        }
      } catch (err) {
        console.error('[notifications/process] drip failed:', err instanceof Error ? err.message : err);
      }
    }

    // ── Broadcasts: queued by the admin, sent a page at a time ─────────────
    // The sender lives in lib/broadcastSender so the admin's "Send now" can
    // start a broadcast at once; this hourly run finishes whatever is left.
    if (unsubSecret) {
      try {
        const r = await runBroadcasts({ db, brand, appUrl, unsubSecret, budgetMs: 240_000 });
        sent.push(...r.log);
      } catch (err) {
        console.error('[notifications/process] broadcast failed:', err instanceof Error ? err.message : err);
      }
    }

    // A run where most users errored is a broken system, not a quiet hour, and
    // it should not read as ok in the cron log.
    const widespreadFailure = usersConsidered > 0 && usersFailed >= Math.max(5, usersConsidered / 2);
    if (widespreadFailure) {
      console.error(
        `[notifications/process] ${usersFailed} of ${usersConsidered} users failed — first error: ${firstFailure}. ` +
        'A failure this uniform is usually a missing Firestore composite index, not bad data. ' +
        'Check firestore.indexes.json is deployed.',
      );
    }

    return NextResponse.json({
      ok: !widespreadFailure,
      sent,
      debug: {
        rulesEnabled: rules,
        aiEnabled,
        usersConsidered,
        usersFailed,
        firstFailure,
        usersWithActiveProgram,
        // The single pass over the leads: how many were read, and how many each sequence handled.
        leadPass,
        // Shadow mode: what a narrower user selection would have read this run, and any user it would have missed.
        shadow: shadowOut,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[notifications/process] Fatal error:', msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
