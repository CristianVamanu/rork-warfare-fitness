export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST { answers } : a training week written by AI for the signed-in member,
 * from the exercise library only. Nothing is saved here; the member reviews
 * it in the Workout Builder and saves it through /api/programs/custom.
 *
 * This endpoint was switched off once because nothing bounded what the model
 * returned. Everything that bounds it now is in lib/aiProgram and is code,
 * not prompt: the menu the model may choose from, the removal of every
 * exercise that loads an area the member flagged, and the clamping of every
 * number. If the answer is still unusable after one retry the member is told
 * so and the attempt is not counted.
 *
 * Members only: an active membership (a store or card trial counts), or
 * staff. No free try, and two builds a calendar month, by the owner's decision.
 */
import { NextRequest, NextResponse } from 'next/server';
import OpenAI from 'openai';
import { chat, textModels } from '@/lib/aiChat';
import { getSecret } from '@/lib/secrets';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { verifyAuthedNotTfaPending } from '@/lib/verifyAdmin';
import { hasActiveSubscription } from '@/lib/membership';
import { checkAndIncrementUsage, refundUsage, getRemainingUsage, resolveLocalDate, ORG_BUDGET_MSG } from '@/lib/usageLimit';
import { cleanAnswers, candidateExercises, buildPrompt, sanitizeAiProgram, monthKey, MIN_CANDIDATES, MONTHLY_BUILDS, type LibraryExercise } from '@/lib/aiProgram';
import { with3D } from '@/lib/demo3d/find';

const FEATURE = 'ai-program';
// Members: MONTHLY_BUILDS a calendar month. A program is meant to be followed
// for weeks, not rebuilt daily, and each build is a paid AI call. Staff get
// room to test.
const STAFF_MONTHLY = 50;
const MEMBERS_ONLY = 'Building a program with AI is for members. Start your membership to use it.';

/** The monthly allowance for this account, or null when it may not use the feature at all. */
async function allowanceFor(uid: string): Promise<number | null> {
  const app = getAdminApp();
  if (!app) return null;
  const profile = (await getAdminDb(app).collection('users').doc(uid).get()).data() ?? {};
  if (profile.role === 'admin' || profile.role === 'trainer') return STAFF_MONTHLY;
  return hasActiveSubscription(profile) ? MONTHLY_BUILDS : null;
}

/** How many builds are left this month, so the screen can say so before the first one. */
export async function GET(req: NextRequest) {
  const auth = await verifyAuthedNotTfaPending(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const app = getAdminApp();
  if (!app) return NextResponse.json({ error: 'Server not configured' }, { status: 500 });
  const allowance = await allowanceFor(auth.uid);
  if (allowance === null) return NextResponse.json({ error: MEMBERS_ONLY, membersOnly: true }, { status: 403 });
  const remaining = await getRemainingUsage(app, auth.uid, FEATURE, allowance, monthKey(resolveLocalDate(req)));
  return NextResponse.json({ remaining, monthlyLimit: allowance });
}

export async function POST(req: NextRequest) {
  // Anything thrown before the AI call (a database read, the usage counter)
  // used to leave as a bare 500 page, which the app could only show as
  // "Something went wrong". It now says what it is and is logged.
  try {
    return await build(req);
  } catch (err) {
    console.error('[build-my-program] failed before the AI call:', err instanceof Error ? err.stack ?? err.message : err);
    return NextResponse.json({ error: 'The workout builder hit a server error before it started. Nothing was saved. Try again in a moment.' }, { status: 500 });
  }
}

async function build(req: NextRequest): Promise<NextResponse> {
  const auth = await verifyAuthedNotTfaPending(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const uid = auth.uid;
  const app = getAdminApp();
  if (!app) return NextResponse.json({ error: 'Server not configured' }, { status: 500 });
  const allowance = await allowanceFor(uid);
  if (allowance === null) return NextResponse.json({ error: MEMBERS_ONLY, membersOnly: true }, { status: 403 });

  const apiKey = await getSecret('OPENAI_API_KEY');
  if (!apiKey) return NextResponse.json({ error: 'AI is not set up on this server yet.' }, { status: 500 });

  const body = (await req.json().catch(() => null)) as { answers?: unknown } | null;
  const answers = cleanAnswers(body?.answers);

  // The menu: the library, minus what they have no kit for and minus
  // everything that loads an area they flagged.
  const db = getAdminDb(app);
  const snap = await db.collection('exerciseLibrary').limit(2000).get();
  // Tests and cooldowns are in the library to look up, not to be programmed.
  const library: LibraryExercise[] = with3D(snap.docs.map((d) => {
    const v = d.data();
    return { name: String(v.name ?? ''), aliases: Array.isArray(v.aliases) ? v.aliases.map(String) : [], muscleGroups: Array.isArray(v.muscleGroups) ? v.muscleGroups.map(String) : [], equipment: Array.isArray(v.equipment) ? v.equipment.map(String) : [] };
  })).filter((v) => !/\btest\b|range of motion|cooldown|warmup/i.test(v.name));
  const menu = candidateExercises(library, answers);
  if (menu.length < MIN_CANDIDATES) {
    return NextResponse.json({
      error: answers.avoidAreas.length
        ? 'With those areas left out and that equipment there are too few exercises left to build a safe week. Please speak to a doctor or physiotherapist about what you can train, or pick one of our programs.'
        : 'There are too few exercises in the library for that equipment. Try a different equipment choice.',
      tooFew: true,
    }, { status: 422 });
  }

  // The bucket is the member's own calendar month, so the allowance resets on their 1st.
  const today = monthKey(resolveLocalDate(req));
  const usage = await checkAndIncrementUsage(app, uid, FEATURE, allowance, today);
  if (!usage.allowed) {
    return NextResponse.json({ error: usage.orgLimitReached ? ORG_BUDGET_MSG : `You have used this month's ${allowance} builds. You can build again next month.`, remaining: 0 }, { status: 429 });
  }

  try {
    const openai = new OpenAI({ apiKey, timeout: 60_000, maxRetries: 1 });
    const prompt = buildPrompt(answers, menu);
    let best: ReturnType<typeof sanitizeAiProgram> | null = null;
    // One retry: a model that slips once usually gets it right when asked again.
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await chat(openai, textModels(), {
        max_tokens: 2500, temperature: attempt === 0 ? 0.6 : 0.3,
        response_format: { type: 'json_object' },
        // The retry is told what the checks found, so it fixes those rather
        // than rolling the dice again.
        messages: attempt === 0 || !best?.problems.length ? [{ role: 'user', content: prompt }] : [
          { role: 'user', content: prompt },
          { role: 'user', content: `Your previous week was rejected by our checks:\n${best.problems.map((p) => `- ${p}`).join('\n')}\nWrite the week again, fixing every point, with all the rules above.` },
        ],
      });
      let parsed: unknown = null;
      try { parsed = JSON.parse(res.choices[0]?.message?.content ?? ''); } catch { /* handled as unusable below */ }
      const checked = sanitizeAiProgram(parsed, menu, answers);
      if (!best || checked.problems.length < best.problems.length) best = checked;
      if (checked.problems.length === 0) break;
    }
    if (!best || best.problems.length > 0) {
      await refundUsage(app, uid, FEATURE, today);
      console.warn('[build-my-program] unusable after retry:', best?.problems);
      // 422/500, not 502: the proxy in front of this server replaces the body
      // of a 502 with its own error page, and the member saw "Something went
      // wrong" instead of this message.
      const overCap = (best?.problems ?? []).some((p) => / sets a week; /.test(p));
      return NextResponse.json({
        error: overCap
          ? `That many training days in that style is more work for one body area than ${answers.experience} level allows in a week. Nothing was used up. Try fewer days per week, a different workout style, or a higher intensity level.`
          : (best?.problems ?? []).some((p) => /no day to recover/.test(p))
            ? 'With that many training days there was no order that gives every body area a day to recover. Nothing was used up. Try again, or pick fewer days per week.'
            : 'The AI could not build a full week from those answers. Nothing was used up; try again or change an answer.',
      }, { status: 422 });
    }
    return NextResponse.json({ program: best.value, answers, remaining: usage.remaining ?? null });
  } catch (err) {
    await refundUsage(app, uid, FEATURE, today).catch(() => {});
    console.error('[build-my-program] failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'Could not reach the AI just now. Nothing was used up; try again in a moment.' }, { status: 500 });
  }
}
