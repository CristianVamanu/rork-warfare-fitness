export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import OpenAI from 'openai';
import { getSecret } from '@/lib/secrets';
import { getAdminApp } from '@/lib/firebase-admin';
import { checkAndIncrementUsage, getRemainingUsage, refundUsage, resolveConfiguredDailyLimit, resolveLocalDate, ORG_BUDGET_MSG } from '@/lib/usageLimit';
import { verifyAuthed } from '@/lib/verifyAdmin';
import { verifyFeatureAccess, refundTaste } from '@/lib/verifyFeatureAccess';
import { z } from 'zod';
import { fetchProduct } from '@/lib/foodFacts';
import { visionModels } from '@/lib/visionModels';
import { barcodeInPhoto } from '@/lib/photoBarcode';
import { askAdapting, isMissing } from '@/lib/visionAsk';

// Bounds are deliberately generous — a whole pizza is ~2,500 kcal — but
// finite. The point is to reject nonsense, not to second-guess the model.
const grams = z.coerce.number().finite().min(0).max(1000).catch(0);
const per100 = z.coerce.number().finite().min(0).max(100).catch(0);
const NutritionEstimate = z.object({
  name: z.string().trim().min(1).max(120).catch('Meal'),
  calories: z.coerce.number().finite().min(0).max(5000),
  protein: grams,
  carbs: grams,
  fat: grams,
  // The portion the estimate covers, e.g. "500 ml bottle" or "1 plate (~350 g)".
  portion: z.string().trim().min(1).max(60).catch('1 serving'),
  // Not z.coerce: Boolean('false') is true.
  packaged: z.preprocess((v) => (typeof v === 'string' ? ['true', 'yes', '1'].includes(v.trim().toLowerCase()) : v === true), z.boolean()).catch(false),
}).strip();

/**
 * What the model is asked for. Guessing a portion's TOTALS in one go was where
 * the big misses came from (a 40 g bag of crisps logged as 1,000 kcal): the
 * nutrition density of a food is well known and stable, the weight is the
 * uncertain part. So the model reports per-100 g values (from the label when
 * it can read one) and the weight separately, and the totals are computed
 * here, then checked against the 4/4/9 energy rule.
 */
const ModelEstimate = z.object({
  name: z.string().trim().min(1).max(120).catch('Meal'),
  packaged: z.preprocess((v) => (typeof v === 'string' ? ['true', 'yes', '1'].includes(v.trim().toLowerCase()) : v === true), z.boolean()).catch(false),
  labelRead: z.preprocess((v) => (typeof v === 'string' ? ['true', 'yes', '1'].includes(v.trim().toLowerCase()) : v === true), z.boolean()).catch(false),
  barcode: z.string().trim().regex(/^\d{8,14}$/).optional().catch(undefined),
  portion: z.string().trim().min(1).max(60).catch('1 serving'),
  portionGrams: z.coerce.number().finite().min(1).max(3000),
  kcalPer100: z.coerce.number().finite().min(0).max(950),
  proteinPer100: per100, carbsPer100: per100, fatPer100: per100,
}).strip();
type ModelEstimate = z.infer<typeof ModelEstimate>;

/** Exact per-100 g values from Open Food Facts when the photo shows a readable barcode. */
async function lookupBarcode(code: string): Promise<{ name: string; kcal: number; p: number; c: number; f: number; packGrams: number | null } | null> {
  try {
    // Three seconds at most: this is a bonus on top of the photo estimate, not worth a long wait.
    const { data: d } = await fetchProduct<{ status?: number; product?: { product_name?: string; product_quantity?: number | string; nutriments?: Record<string, number> } }>(code, 3_000);
    const n = d.product?.nutriments;
    if (d.status !== 1 || !n || !(n['energy-kcal_100g'] > 0)) return null;
    const q = Number(d.product?.product_quantity);
    return { name: d.product?.product_name || '', kcal: n['energy-kcal_100g'], p: n.proteins_100g || 0, c: n.carbohydrates_100g || 0, f: n.fat_100g || 0, packGrams: q > 0 && q < 5000 ? q : null };
  } catch { return null; }
}

function totals(m: ModelEstimate, label: { name: string; kcal: number; p: number; c: number; f: number; packGrams: number | null } | null) {
  const grams = label?.packGrams && m.packaged ? label.packGrams : m.portionGrams;
  let kcal100 = label?.kcal ?? m.kcalPer100;
  const p100 = label?.p ?? m.proteinPer100, c100 = label?.c ?? m.carbsPer100, f100 = label?.f ?? m.fatPer100;
  // Energy check: calories must roughly agree with the macros (4/4/9). When
  // nothing was read off a label and they disagree by over 20%, the macros
  // win, since a single wrong calorie figure is the likelier mistake.
  const fromMacros = 4 * p100 + 4 * c100 + 9 * f100;
  if (!label && !m.labelRead && fromMacros > 0 && Math.abs(kcal100 - fromMacros) / fromMacros > 0.2) kcal100 = fromMacros;
  const k = grams / 100;
  return {
    name: (label?.name || m.name).slice(0, 120),
    calories: Math.round(kcal100 * k),
    protein: Math.round(p100 * k * 10) / 10,
    carbs: Math.round(c100 * k * 10) / 10,
    fat: Math.round(f100 * k * 10) / 10,
    portion: (label?.packGrams && m.packaged ? `${Math.round(grams)} g pack` : m.portion).slice(0, 60),
    packaged: m.packaged,
    source: label ? 'barcode' : m.labelRead ? 'label' : 'estimate',
  };
}

/** An error whose message is written for the member and safe to show as is. */
class UserFacingError extends Error {}

// How hard the model thinks before answering. At the minimum it answered in
// about 2 seconds but named things that were not there (a bottle of water as
// Pringles, plain pretzels as chocolate ones). 'low' makes it look properly.
// OPENAI_FOOD_REASONING can set 'medium' (slower, more careful) without a code change.
const FOOD_EFFORT: 'low' | 'medium' = process.env.OPENAI_FOOD_REASONING === 'medium' ? 'medium' : 'low';

// The first model gets 12 seconds: it normally answers in a few, and a slow
// one should hand over quickly. The last gets 30, since nothing follows it.
const MODEL_TIMEOUT_MS = 12_000, LAST_MODEL_TIMEOUT_MS = 30_000;

const DEFAULT_DAILY_ANALYSIS_LIMIT = 20;
const resolveDailyLimit = (app: NonNullable<ReturnType<typeof getAdminApp>>) =>
  resolveConfiguredDailyLimit(app, 'foodAnalysisDailyLimit', DEFAULT_DAILY_ANALYSIS_LIMIT);

// So the page can show "X left today" before the user even takes a photo.
export async function GET(req: NextRequest) {
  const authCheck = await verifyAuthed(req);
  if ('error' in authCheck) return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });

  const app = getAdminApp();
  if (!app) return NextResponse.json({ error: 'Server not configured' }, { status: 500 });

  const dailyLimit = await resolveDailyLimit(app);
  const remaining = await getRemainingUsage(app, authCheck.uid, 'food-analysis', dailyLimit, resolveLocalDate(req));
  return NextResponse.json({ remaining, dailyLimit });
}

export async function POST(req: NextRequest) {
  // Verifies the caller's own Firebase login token rather than trusting a
  // client-supplied uid — without this, anyone could send a fresh random uid
  // on every request and bypass the per-user daily rate limit entirely,
  // running unlimited OpenAI calls on this app's bill.
  const authCheck = await verifyAuthed(req);
  if ('error' in authCheck) return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
  const uid = authCheck.uid;

  // Tracked so the catch block only ever refunds a count it actually
  // incremented THIS request.
  let usageApp: ReturnType<typeof getAdminApp> = null;
  // Set when this request spent a non-member's one free try.
  let tasteApp: ReturnType<typeof getAdminApp> = null;

  try {
    const app = getAdminApp();
    if (!app) return NextResponse.json({ error: 'Server not configured' }, { status: 500 });

    // The PaywallGate on this tool client-side ('nutrition-ai') was
    // UI-only — this endpoint never checked membership/plan access, only
    // a daily count, so anyone with a valid token could call it directly
    // regardless of plan. See verifyFeatureAccess.
    // The membership check, the API key, the daily limit and the upload are
    // independent, so they run together instead of one after another.
    const t0 = Date.now();
    const [access, apiKey, dailyLimit, body] = await Promise.all([
      verifyFeatureAccess(app, uid, 'nutrition-ai'),
      getSecret('OPENAI_API_KEY'),
      resolveDailyLimit(app),
      req.json().catch(() => null) as Promise<{ base64Image?: unknown } | null>,
    ]);
    if (!access.allowed) return NextResponse.json({ error: access.error }, { status: access.status });
    if (access.tasteUsed) tasteApp = app;

    if (!apiKey) {
      if (tasteApp) await refundTaste(tasteApp, uid, 'nutrition-ai');
      console.error('[analyze-food] OPENAI_API_KEY not configured');
      return NextResponse.json(
        { error: 'OpenAI API key not configured. Add it in Admin → Integrations.' },
        { status: 500 }
      );
    }

    const base64Image = body?.base64Image;
    if (!base64Image || typeof base64Image !== 'string') {
      if (tasteApp) await refundTaste(tasteApp, uid, 'nutrition-ai');
      return NextResponse.json({ error: 'No image provided' }, { status: 400 });
    }
    // Unlike scan-and-go (which validates a data: URL + image count cap),
    // this endpoint used to accept a raw base64 string with no shape or
    // size check at all — a non-image or oversized payload would still be
    // wrapped into a data URL and sent to OpenAI, wasting a full model call
    // (and its cost) before failing, ahead of the daily-count limit below
    // ever having a chance to matter. A plain length cap on the base64
    // string (~6MB of decoded image data) is enough here since this route
    // always assumes JPEG rather than trusting a caller-supplied MIME type.
    if (!/^[A-Za-z0-9+/]+=*$/.test(base64Image) || base64Image.length > 8_000_000) {
      if (tasteApp) await refundTaste(tasteApp, uid, 'nutrition-ai');
      return NextResponse.json({ error: 'Invalid image data' }, { status: 400 });
    }

    // Which models answer, in what order: see lib/visionModels.
    // OPENAI_FOOD_VISION_MODELS can name a different list, comma separated.
    // Models the API has said are gone are left out (re-checked after an hour).
    const listed = visionModels(process.env.OPENAI_FOOD_VISION_MODELS);
    const models = listed.filter((m) => !isMissing(m)).length ? listed.filter((m) => !isMissing(m)) : listed;
    const openai = new OpenAI({ apiKey, maxRetries: 0 });
    const checksMs = Date.now() - t0, tModel = Date.now();
    let model = models[0];
    // Settings differ by model family; askAdapting fits them (see lib/visionAsk).
    // Where the model allows it the answer is deterministic: the same photo
    // used to come back with three different portion guesses.
    const ask = (m: string, timeoutMs: number, signal?: AbortSignal) => askAdapting(m, { maxTokens: 600, temperature: 0, seed: 7, effort: FOOD_EFFORT }, (tuning) => openai.chat.completions.create({
      model: m,
      ...tuning,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `You are a nutrition analyst. Identify the food in the photo and return ONLY valid JSON:
{
  "name": "food name (brand + product if packaged)",
  "packaged": true or false,
  "labelRead": true if you read the nutrition values off a visible label, else false,
  "barcode": "digits of the barcode if clearly readable, else omit",
  "portion": "what the portion is, e.g. '1 bag (40 g)', '1 plate (~350 g)', '500 ml bottle'",
  "portionGrams": weight of the whole portion in grams (ml for drinks),
  "kcalPer100": kcal per 100 g, "proteinPer100": g, "carbsPer100": g, "fatPer100": g
}
If the photo shows no food or drink at all (a person, a room, a blank or unreadable image), return ONLY {"noFood": true}.
Method:
1. Per-100 g values: if a nutrition label is readable, copy its per-100 g column exactly (labelRead: true). Otherwise use standard food-composition values for that food (e.g. potato crisps ~530 kcal, cooked white rice ~130, grilled chicken breast ~165, cola ~42 per 100 ml).
2. Portion weight: if the pack shows a net weight (e.g. "40g", "150 g", "330 ml"), use it. Otherwise judge from size cues (hands, plate, cutlery, can). Typical sizes: single-serve crisp bag 25-45 g, sharing bag 120-200 g, chocolate bar 40-50 g, can 330 ml, dinner plate of food 300-500 g.
3. Never invent extra food that is not visible. Be consistent: the same photo must give the same answer.
4. Name only what you can see. Give a brand or product name only when you can read it on the pack; if you cannot read it, describe the item plainly ("bottle of water", "pretzels", "crisps"). Do not guess from the shape or colour of the container.
5. Do not add a flavour, coating or filling (chocolate, cheese, cream) unless it is visible or printed on the pack.
6. Plain water, sparkling water, black coffee and plain tea are 0 kcal with 0 g of protein, carbs and fat.`,
            },
            {
              type: 'image_url',
              image_url: { url: `data:image/jpeg;base64,${base64Image}`, detail: 'high' },
            },
          ],
        },
      ],
    } as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming, { timeout: timeoutMs, signal }));

    // The member is known to have access by now, so the first model is asked
    // straight away, while the daily count is checked and stepped. If the
    // count says no, the request is cancelled. This takes the count's half
    // second or so off every analysis.
    // A pack photographed with its barcode in view needs no model at all: the
    // barcode is read from the photo here (tens of milliseconds) and, when the
    // product and its pack size are on record, that record is the answer.
    const code = await barcodeInPhoto(Buffer.from(base64Image, 'base64'));
    if (code) {
      const [label, counted] = await Promise.all([lookupBarcode(code), checkAndIncrementUsage(app, uid, 'food-analysis', dailyLimit, resolveLocalDate(req))]);
      if (!counted.allowed) {
        if (tasteApp) await refundTaste(tasteApp, uid, 'nutrition-ai');
        return NextResponse.json(
          { error: counted.orgLimitReached ? ORG_BUDGET_MSG : `Daily analysis limit reached (${dailyLimit}/day). Try again tomorrow.`, remaining: 0 },
          { status: 429 }
        );
      }
      usageApp = app;
      if (label?.name && label.packGrams) {
        const fromPack = totals({ name: label.name, packaged: true, labelRead: true, portion: '1 pack', portionGrams: label.packGrams, kcalPer100: label.kcal, proteinPer100: label.p, carbsPer100: label.c, fatPer100: label.f }, label);
        const ok = NutritionEstimate.safeParse(fromPack);
        if (ok.success) {
          console.log(`[analyze-food] barcode in photo ${code} total ${Date.now() - t0}ms (no model)`);
          return NextResponse.json({ ...ok.data, source: fromPack.source, portionGrams: Math.round(label.packGrams), remaining: counted.remaining });
        }
      }
      // The product is not on record, or its pack size is not: the model takes over.
      // The scan is already counted, so the count below is skipped.
    }
    const alreadyCounted = code ? { allowed: true as const, remaining: await getRemainingUsage(app, uid, 'food-analysis', dailyLimit, resolveLocalDate(req)) } : null;

    const early = new AbortController();
    const firstStarted = Date.now();
    const first = ask(models[0], MODEL_TIMEOUT_MS, early.signal).then((r) => ({ ok: true as const, r }), (e: unknown) => ({ ok: false as const, e }));

    const usage = alreadyCounted ?? await checkAndIncrementUsage(app, uid, 'food-analysis', dailyLimit, resolveLocalDate(req)).catch((e) => { early.abort(); throw e; });
    if (!usage.allowed) {
      early.abort();
      if (tasteApp) await refundTaste(tasteApp, uid, 'nutrition-ai');
      return NextResponse.json(
        { error: usage.orgLimitReached ? ORG_BUDGET_MSG : `Daily analysis limit reached (${dailyLimit}/day). Try again tomorrow.`, remaining: 0 },
        { status: 429 }
      );
    }
    usageApp = app;


    let response: Awaited<ReturnType<typeof ask>> | null = null;
    let lastError: unknown = null;
    {
      const f = await first;
      if (f.ok) response = f.r;
      else { lastError = f.e; console.warn(`[analyze-food] ${models[0]} failed after ${Date.now() - firstStarted}ms: ${(f.e as Error)?.message}`); }
    }
    for (let i = 1; i < models.length && !response; i++) {
      model = models[i];
      const tTry = Date.now();
      // The last model in the list gets longer: there is nothing after it.
      try { response = await ask(model, i === models.length - 1 ? LAST_MODEL_TIMEOUT_MS : MODEL_TIMEOUT_MS); }
      catch (e) { lastError = e; console.warn(`[analyze-food] ${model} failed after ${Date.now() - tTry}ms: ${(e as Error)?.message}`); }
    }
    if (!response) throw lastError ?? new Error('No vision model answered');

    const modelMs = Date.now() - tModel;
    const content = response.choices[0]?.message?.content?.trim() || '{}';
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new UserFacingError('Could not read that photo. Try again with the food clearly in view.');

    // The model's JSON used to go straight back to the client, and from
    // there straight into logMealAction → Firestore, with no shape check at
    // all: a negative calorie count, "unknown" where a number belongs, or a
    // stray extra key all flowed through into the events collection and
    // then into statsCache arithmetic. This is an *estimate* from a vision
    // model; the one thing that must be true about it is that it is a set
    // of finite, non-negative numbers in a plausible range. Unknown keys are
    // stripped, numbers are coerced (the model sometimes quotes them) and
    // clamped, and anything that still fails is a hard error — which the
    // catch below turns into a refunded usage credit rather than a charge
    // for garbage.
    let modelJson: unknown;
    try { modelJson = JSON.parse(jsonMatch[0]); } catch { throw new UserFacingError('Could not read that photo. Try again with the food clearly in view.'); }
    // A photo of a desk used to come back as a confident meal. Nothing is
    // charged for it: the catch below refunds the scan.
    if ((modelJson as { noFood?: unknown })?.noFood === true) {
      throw new UserFacingError('No food found in that photo. Point the camera at the meal or the pack and try again.');
    }
    const raw = ModelEstimate.safeParse(modelJson);
    if (!raw.success) {
      throw new UserFacingError('Could not get a usable estimate from that photo. Try another angle or better light.');
    }
    const tLabel = Date.now();
    const label = raw.data.barcode ? await lookupBarcode(raw.data.barcode) : null;
    // One line per analysis in the server log, so a slow one can be traced to its cause.
    console.log(`[analyze-food] ${model} checks ${checksMs}ms model ${modelMs}ms barcode ${raw.data.barcode ? Date.now() - tLabel : 0}ms total ${Date.now() - t0}ms`);
    const parsed = NutritionEstimate.safeParse(totals(raw.data, label));
    if (!parsed.success) {
      throw new UserFacingError('Could not get a usable estimate from that photo. Try another angle or better light.');
    }
    const t = totals(raw.data, label);
    return NextResponse.json({ ...parsed.data, source: t.source, portionGrams: Math.round(label?.packGrams && raw.data.packaged ? label.packGrams : raw.data.portionGrams), remaining: usage.remaining });
  } catch (err: unknown) {
    console.error('[analyze-food] Error:', err);
    let remaining: number | undefined;
    if (tasteApp) await refundTaste(tasteApp, uid, 'nutrition-ai');
    if (usageApp) {
      await refundUsage(usageApp, uid, 'food-analysis', resolveLocalDate(req));
      const dailyLimit = await resolveDailyLimit(usageApp);
      remaining = await getRemainingUsage(usageApp, uid, 'food-analysis', dailyLimit, resolveLocalDate(req));
    }
    // Only our own wording reaches the member. A raw provider error
    // ("429 You exceeded your current quota...") says nothing they can act on.
    const friendly = err instanceof UserFacingError;
    const message = friendly ? err.message : 'The analyzer is busy right now. Your scan was not used. Try again in a moment.';
    return NextResponse.json({ error: message, remaining }, { status: friendly ? 422 : 500 });
  }
}
