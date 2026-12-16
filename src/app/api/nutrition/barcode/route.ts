export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { getAdminApp } from '@/lib/firebase-admin';
import { checkAndIncrementUsage, refundUsage, getRemainingUsage, resolveConfiguredDailyLimit, resolveLocalDate, ORG_BUDGET_MSG } from '@/lib/usageLimit';
import { verifyAuthed } from '@/lib/verifyAdmin';
import { verifyFeatureAccess, refundTaste } from '@/lib/verifyFeatureAccess';
import { fetchProduct } from '@/lib/foodFacts';

const DEFAULT_DAILY_SCAN_LIMIT = 20;

interface OpenFoodFactsResponse {
  status: number;
  product?: {
    product_name?: string;
    brands?: string;
    nutriscore_grade?: string;   // 'a' | 'b' | 'c' | 'd' | 'e'
    nova_group?: number;         // 1-4, processing level (1 = unprocessed, 4 = ultra-processed)
    ecoscore_grade?: string;     // 'a' | 'b' | 'c' | 'd' | 'e' — environmental impact
    additives_tags?: string[];
    labels_tags?: string[];      // e.g. 'en:organic', 'en:vegan'
    ingredients_text?: string;
    serving_quantity?: number | string; // grams (ml for drinks) in one serving
    serving_size?: string;              // as printed, e.g. "30 g (1 bar)"
    nutrient_levels?: {
      fat?: 'low' | 'moderate' | 'high';
      'saturated-fat'?: 'low' | 'moderate' | 'high';
      sugars?: 'low' | 'moderate' | 'high';
      salt?: 'low' | 'moderate' | 'high';
    };
    nutriments?: {
      'energy-kcal_100g'?: number;
      'energy-kcal'?: number;
      'energy-kj_100g'?: number;
      'energy_100g'?: number;      // kJ
      'proteins_100g'?: number;
      'carbohydrates_100g'?: number;
      'fat_100g'?: number;
      'fiber_100g'?: number;
      'sugars_100g'?: number;
      'salt_100g'?: number;
    };
  };
}

const KNOWN_LABELS: Record<string, string> = {
  'en:organic': 'Organic',
  'en:vegan': 'Vegan',
  'en:vegetarian': 'Vegetarian',
  'en:gluten-free': 'Gluten-Free',
  'en:no-preservatives': 'No Preservatives',
  'en:no-additives': 'No Additives',
  'en:fair-trade': 'Fair Trade',
  'en:palm-oil-free': 'Palm Oil Free',
};

export async function GET(req: NextRequest) {
  // Verifies the caller's own login token instead of trusting a
  // client-supplied uid — see analyze-food/route.ts for why this matters.
  const authCheck = await verifyAuthed(req);
  if ('error' in authCheck) return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
  const uid = authCheck.uid;

  // Tracked so the outer catch only ever refunds a count it actually
  // incremented THIS request.
  let usageApp: ReturnType<typeof getAdminApp> = null;
  // Set when this request spent a non-member's one free try.
  let tasteApp: ReturnType<typeof getAdminApp> = null;

  try {
    const code = req.nextUrl.searchParams.get('code');
    if (!code) return NextResponse.json({ error: 'Barcode required' }, { status: 400 });

    // Product barcodes are numeric only (EAN-8/13, UPC-A/E). Anything else
    // (a stray QR scan, say) is turned away before any other work is done:
    // nothing has been counted yet, so there is nothing to refund.
    if (!/^\d{6,14}$/.test(code)) return NextResponse.json({ error: 'Invalid barcode format' }, { status: 400 });

    const app = getAdminApp();
    if (!app) return NextResponse.json({ error: 'Server not configured' }, { status: 500 });

    // The product lookup starts now and runs while the membership and
    // daily-limit checks below are made, instead of after them: the member
    // waits for the slower of the two, not the sum. The lookup is free and the
    // caller is already signed in; its result is only handed over once the
    // checks pass. Errors are held and raised where the result is used.
    const t0 = Date.now();
    let lookupMs = 0;
    const lookup = fetchProduct<OpenFoodFactsResponse>(code, 8_000)
      .then((r) => { lookupMs = Date.now() - t0; return { ok: true as const, ...r }; })
      .catch((error: unknown) => { lookupMs = Date.now() - t0; return { ok: false as const, error }; });

    // The PaywallGate on this tool client-side ('barcode') was UI-only —
    // this endpoint itself never checked membership/plan access, only a
    // daily count. Anyone with a valid Firebase token could call it
    // directly regardless of plan. See verifyFeatureAccess for the details.
    const [access, dailyLimit] = await Promise.all([
      verifyFeatureAccess(app, uid, 'barcode'),
      resolveConfiguredDailyLimit(app, 'barcodeScanDailyLimit', DEFAULT_DAILY_SCAN_LIMIT),
    ]);
    if (!access.allowed) return NextResponse.json({ error: access.error }, { status: access.status });
    if (access.tasteUsed) tasteApp = app;

    const usage = await checkAndIncrementUsage(app, uid, 'barcode', dailyLimit, resolveLocalDate(req));
    if (!usage.allowed) {
      if (tasteApp) await refundTaste(tasteApp, uid, 'barcode');
      return NextResponse.json(
        { error: usage.orgLimitReached ? ORG_BUDGET_MSG : `Daily scan limit reached (${dailyLimit}/day). Try again tomorrow.`, remaining: 0 },
        { status: 429 }
      );
    }
    usageApp = app;
    const checksMs = Date.now() - t0;

    const found = await lookup;
    // One line per scan in the server log, so a slow scan can be traced to its cause.
    console.log(`[barcode] ${code} checks ${checksMs}ms lookup ${lookupMs}ms${found.ok && found.cached ? ' (remembered)' : ''} total ${Date.now() - t0}ms`);
    if (!found.ok) throw found.error;
    const data = found.data;

    if (data.status !== 1 || !data.product) {
      // Not found is a common, non-error outcome (OpenFoodFacts' database
      // has real gaps) — refunded like any other failed attempt rather
      // than silently burning one of the user's limited daily scans on a
      // product that was simply never barcoded in the first place.
      await refundUsage(app, uid, 'barcode', resolveLocalDate(req));
      if (tasteApp) await refundTaste(tasteApp, uid, 'barcode');
      return NextResponse.json({ error: 'Product not found', remaining: usage.remaining + 1 }, { status: 404 });
    }

    const { product } = data;
    const n = product.nutriments || {};

    // Many entries, mostly from outside the US, list energy in kilojoules
    // only. Those came back as 0 kcal and were logged as a zero-calorie food.
    const kj = n['energy-kj_100g'] || n['energy_100g'] || 0;
    const kcal100 = n['energy-kcal_100g'] || (kj > 0 ? kj / 4.184 : 0);
    // The product exists but nobody has entered its nutrition table.
    const noNutrition = !(kcal100 > 0) && !(n['proteins_100g'] || n['carbohydrates_100g'] || n['fat_100g']);
    const sq = Number(product.serving_quantity);
    const servingGrams = Number.isFinite(sq) && sq > 0 && sq <= 2000 ? Math.round(sq) : null;

    const grade = product.nutriscore_grade?.toLowerCase();
    const validGrade = grade && ['a', 'b', 'c', 'd', 'e'].includes(grade) ? grade : null;
    const ecoGrade = product.ecoscore_grade?.toLowerCase();
    const validEcoGrade = ecoGrade && ['a', 'b', 'c', 'd', 'e'].includes(ecoGrade) ? ecoGrade : null;

    const labels = (product.labels_tags ?? [])
      .map((tag) => KNOWN_LABELS[tag])
      .filter((label): label is string => !!label);

    return NextResponse.json({
      remaining: usage.remaining,
      name: product.product_name || 'Unknown Product',
      brand: product.brands || '',
      nutriScoreGrade: validGrade,
      novaGroup: product.nova_group ?? null,
      ecoScoreGrade: validEcoGrade,
      additivesCount: product.additives_tags?.length ?? 0,
      additives: (product.additives_tags ?? []).map((t) => t.replace(/^en:/, '').toUpperCase()),
      nutrientLevels: product.nutrient_levels ?? null,
      labels,
      noNutrition,
      servingGrams,
      nutrition: {
        name: product.product_name || 'Unknown Product',
        // Deliberately NO fallback to `energy-kcal` — that's OpenFoodFacts'
        // PER-SERVING figure, while every other macro here (and the
        // client's `servingGrams / 100` scaling) is strictly per-100g.
        // Mixing them reported a 40g serving's 250 kcal as if it were per
        // 100g, so a user logging 200g recorded 500 kcal for what is really
        // ~1250 — and the macros, which have no such fallback, silently
        // disagreed with the calorie number on the very same card.
        calories: Math.round(kcal100),
        protein: Math.round((n['proteins_100g'] || 0) * 10) / 10,
        carbs: Math.round((n['carbohydrates_100g'] || 0) * 10) / 10,
        fat: Math.round((n['fat_100g'] || 0) * 10) / 10,
        fiber: Math.round((n['fiber_100g'] || 0) * 10) / 10,
        sugar: Math.round((n['sugars_100g'] || 0) * 10) / 10,
        salt: Math.round((n['salt_100g'] || 0) * 10) / 10,
      },
    });
  } catch (err) {
    console.error('Barcode lookup error:', err);
    let remaining: number | undefined;
    if (tasteApp) await refundTaste(tasteApp, uid, 'barcode');
    if (usageApp) {
      await refundUsage(usageApp, uid, 'barcode', resolveLocalDate(req));
      const dailyLimit = await resolveConfiguredDailyLimit(usageApp, 'barcodeScanDailyLimit', DEFAULT_DAILY_SCAN_LIMIT);
      remaining = await getRemainingUsage(usageApp, uid, 'barcode', dailyLimit, resolveLocalDate(req));
    }
    return NextResponse.json({ error: 'Lookup failed', remaining }, { status: 500 });
  }
}
