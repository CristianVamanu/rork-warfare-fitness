export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Admin only: runs one food photo through several model settings at once and
 * reports, for each, how long it took and what it answered. It exists to pick
 * the analyser's model on evidence (real photos, this server, this account)
 * rather than on published figures. Nothing is saved and no member limit is
 * touched; each run costs a few model calls.
 */
import { NextRequest, NextResponse } from 'next/server';
import OpenAI from 'openai';
import { verifyAdmin } from '@/lib/verifyAdmin';
import { getSecret } from '@/lib/secrets';
import { FOOD_PROMPT } from '@/lib/foodPrompt';

// [label, model, reasoning effort or null for models without one, which photo size]
const CONFIGS: [string, string, string | null, 'full' | 'small'][] = [
  ['Luna 5.6, no thinking', 'gpt-5.6-luna', 'none', 'full'],
  ['Luna 5.6, no thinking, smaller photo', 'gpt-5.6-luna', 'none', 'small'],
  ['Luna 5.6, low thinking (live now)', 'gpt-5.6-luna', 'low', 'full'],
  ['Luna 6, no thinking', 'gpt-6-luna', 'none', 'full'],
  ['Luna 6, low thinking', 'gpt-6-luna', 'low', 'full'],
  ['GPT-4.1 mini (retires 14 Jan)', 'gpt-4.1-mini', null, 'full'],
];
const RUNS = 3;

export async function POST(req: NextRequest) {
  const check = await verifyAdmin(req);
  if ('error' in check) return NextResponse.json({ error: check.error }, { status: check.status });
  const apiKey = await getSecret('OPENAI_API_KEY');
  if (!apiKey) return NextResponse.json({ error: 'OpenAI not configured.' }, { status: 500 });
  const body = await req.json().catch(() => null) as { base64Image?: unknown; smallImage?: unknown } | null;
  const img = body?.base64Image;
  const okImg = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9+/]+=*$/.test(v) && v.length <= 8_000_000;
  const small = okImg(body?.smallImage) ? body.smallImage : null;
  if (!okImg(img)) return NextResponse.json({ error: 'Invalid image data' }, { status: 400 });

  const openai = new OpenAI({ apiKey, maxRetries: 0 });
  // Every setting is run three times, all at once, so each row has a typical time and a worst time.
  const once = async (model: string, effort: string | null, photo: string) => {
    const t0 = Date.now();
    try {
      const res = await openai.chat.completions.create({
        model,
        response_format: { type: 'json_object' },
        ...(effort ? { max_completion_tokens: 2600, reasoning_effort: effort } : { max_tokens: 600, temperature: 0, seed: 7 }),
        messages: [{ role: 'user', content: [{ type: 'text', text: FOOD_PROMPT }, { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${photo}`, detail: 'high' } }] }],
      } as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming, { timeout: 40_000 });
      const ms = Date.now() - t0, text = res.choices[0]?.message?.content?.trim() || '';
      let answer: Record<string, unknown> = {};
      try { answer = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? '{}'); } catch { /* shown as raw text below */ }
      const grams = Number(answer.portionGrams) || 0, k = grams / 100;
      return { ms, ok: true, name: answer.noFood === true ? '(no food found)' : String(answer.name ?? text.slice(0, 80)), portion: String(answer.portion ?? ''),
        calories: Math.round(k * (Number(answer.kcalPer100) || 0)), protein: Math.round(k * (Number(answer.proteinPer100) || 0)), carbs: Math.round(k * (Number(answer.carbsPer100) || 0)), fat: Math.round(k * (Number(answer.fatPer100) || 0)),
        labelRead: answer.labelRead === true };
    } catch (e) {
      return { ms: Date.now() - t0, ok: false, name: (e as Error)?.message?.slice(0, 160) ?? 'failed', portion: '', calories: 0, protein: 0, carbs: 0, fat: 0, labelRead: false };
    }
  };
  const results = await Promise.all(CONFIGS.filter(([, , , size]) => size === 'full' || small).map(async ([label, model, effort, size]) => {
    const runs = await Promise.all(Array.from({ length: RUNS }, () => once(model, effort, size === 'small' ? small! : img)));
    const good = runs.filter((r) => r.ok), times = good.map((r) => r.ms).sort((a, b) => a - b);
    return { label, model, ok: good.length > 0, runs,
      medianMs: times.length ? times[Math.floor(times.length / 2)] : 0, worstMs: times.length ? times[times.length - 1] : 0,
      // Did the three runs agree on what the food is?
      consistent: new Set(good.map((r) => r.name.toLowerCase())).size <= 1 };
  }));
  return NextResponse.json({ results });
}
