/**
 * One place every AI feature asks OpenAI through, so that a model being
 * retired is a change to a list here and not an outage.
 *
 * As of December 2026: the GPT-4o and GPT-4.1 families are scheduled for
 * removal from the API on 14 January 2027, with gpt-6-luna named as the
 * replacement. Each list below puts the current model first and the model the
 * feature has been running on last, so nothing changes for the worse before
 * that date and nothing breaks after it: a model the API reports as gone is
 * skipped (see visionAsk). Settings that differ between model families
 * (token limit name, temperature, reasoning effort) are fitted per model.
 *
 * OPENAI_MODEL and OPENAI_VISION_MODEL still work. Each may name one model or
 * a comma-separated list, first choice first.
 */
import type OpenAI from 'openai';
import { askAdapting, isMissing, type Want } from '@/lib/visionAsk';

const list = (setting: string | undefined, fallback: string[]) => {
  const named = (setting ?? '').split(',').map((m) => m.trim()).filter(Boolean);
  return named.length ? [...new Set(named)] : fallback;
};
/** Text features: coach report, program builders, meal ideas, tips, notifications. */
export const textModels = (setting = process.env.OPENAI_MODEL) => list(setting, ['gpt-6-luna', 'gpt-4o-mini']);
/** Scan and Go, which needs the stronger eye for gym equipment. */
export const sceneModels = (setting = process.env.OPENAI_VISION_MODEL) => list(setting, ['gpt-6-luna', 'gpt-4.1']);

type Body = Record<string, unknown> & { max_tokens: number; temperature?: number; seed?: number };

/**
 * Sends one chat request to the first model in the list that answers.
 * `body` is an ordinary chat-completions body without `model`; its
 * `max_tokens`, `temperature` and `seed` are translated for each model.
 * Works for streamed requests too (pass `stream: true` and type the result).
 */
export async function chat<T = OpenAI.Chat.Completions.ChatCompletion>(openai: OpenAI, models: string[], body: Body, tag = 'ai'): Promise<T> {
  const { max_tokens, temperature, seed, ...rest } = body;
  const want: Want = { maxTokens: max_tokens, temperature, seed };
  const live = models.filter((m) => !isMissing(m));
  let lastError: unknown = null;
  for (const model of live.length ? live : models) {
    try {
      return await askAdapting(model, want, (tuning) => openai.chat.completions.create({ model, ...rest, ...tuning } as never) as unknown as Promise<T>);
    } catch (e) {
      lastError = e;
      console.warn(`[${tag}] ${model} failed: ${(e as Error)?.message}`);
    }
  }
  throw lastError ?? new Error('No model answered');
}
