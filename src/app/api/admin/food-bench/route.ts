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

// [label, model, reasoning effort or null for models without one]
const CONFIGS: [string, string, string | null][] = [
  ['Luna 5.6, no thinking', 'gpt-5.6-luna', 'none'],
  ['Luna 5.6, low thinking', 'gpt-5.6-luna', 'low'],
  ['Luna 6, no thinking', 'gpt-6-luna', 'none'],
  ['Luna 6, low thinking', 'gpt-6-luna', 'low'],
  ['GPT-4.1 mini (retires 14 Jan)', 'gpt-4.1-mini', null],
];

export async function POST(req: NextRequest) {
  const check = await verifyAdmin(req);
  if ('error' in check) return NextResponse.json({ error: check.error }, { status: check.status });
  const apiKey = await getSecret('OPENAI_API_KEY');
  if (!apiKey) return NextResponse.json({ error: 'OpenAI not configured.' }, { status: 500 });
  const body = await req.json().catch(() => null) as { base64Image?: unknown } | null;
  const img = body?.base64Image;
  if (typeof img !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(img) || img.length > 8_000_000) return NextResponse.json({ error: 'Invalid image data' }, { status: 400 });

  const openai = new OpenAI({ apiKey, maxRetries: 0 });
  const results = await Promise.all(CONFIGS.map(async ([label, model, effort]) => {
    const t0 = Date.now();
    try {
      const res = await openai.chat.completions.create({
        model,
        ...(effort ? { max_completion_tokens: 2600, reasoning_effort: effort } : { max_tokens: 600, temperature: 0, seed: 7 }),
        messages: [{ role: 'user', content: [{ type: 'text', text: FOOD_PROMPT }, { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${img}`, detail: 'high' } }] }],
      } as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming, { timeout: 40_000 });
      const ms = Date.now() - t0;
      const text = res.choices[0]?.message?.content?.trim() || '';
      let answer: Record<string, unknown> = {};
      try { answer = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? '{}'); } catch { /* shown as raw text below */ }
      const grams = Number(answer.portionGrams) || 0, kcal100 = Number(answer.kcalPer100) || 0;
      return { label, model, effort, ms, ok: true,
        name: answer.noFood === true ? '(no food found)' : String(answer.name ?? text.slice(0, 80)),
        portion: String(answer.portion ?? ''), calories: Math.round(grams * kcal100 / 100),
        labelRead: answer.labelRead === true, barcode: typeof answer.barcode === 'string' ? answer.barcode : '' };
    } catch (e) {
      return { label, model, effort, ms: Date.now() - t0, ok: false, name: (e as Error)?.message?.slice(0, 160) ?? 'failed', portion: '', calories: 0, labelRead: false, barcode: '' };
    }
  }));
  return NextResponse.json({ results });
}
