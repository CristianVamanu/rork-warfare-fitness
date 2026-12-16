/**
 * Fits one request to whichever OpenAI model is being asked.
 *
 * Model families accept different settings: the GPT-4 family takes
 * `max_tokens`, `temperature` and `seed`; newer families want
 * `max_completion_tokens`, may refuse a fixed temperature or seed, and take a
 * `reasoning_effort` that should be as low as the model allows for a quick
 * answer. Rather than hard-code a table that goes stale each time a model is
 * retired, a request starts with the settings we want, and when the API
 * rejects one by name, that setting is changed and the request is sent again.
 * What worked is remembered per model for the life of the server process, so
 * the adjustment costs a fraction of a second once, not on every photo.
 * A model the API says does not exist is skipped for an hour.
 */
export type Effort = 'none' | 'minimal' | 'low' | null;
export interface Tuning { tokens: 'max_tokens' | 'max_completion_tokens'; temperature: boolean; seed: boolean; effort: Effort; json: boolean }

const EFFORT_LADDER: Effort[] = ['none', 'minimal', 'low', null];

/** The settings to try first for a model nothing is known about yet. */
export function startTuning(model: string): Tuning {
  // The GPT-4 family is known: no reasoning setting, the older token limit name.
  if (/^gpt-4/.test(model)) return { tokens: 'max_tokens', temperature: true, seed: true, effort: null, json: true };
  return { tokens: 'max_completion_tokens', temperature: true, seed: true, effort: 'none', json: true };
}

/** Given the API's complaint, the next settings to try; null when the complaint is not about a setting we can change. */
export function adapt(t: Tuning, message: string): Tuning | null {
  const m = message.toLowerCase();
  if (m.includes('reasoning_effort') || m.includes('reasoning.effort')) {
    const i = EFFORT_LADDER.indexOf(t.effort);
    return i >= 0 && i < EFFORT_LADDER.length - 1 ? { ...t, effort: EFFORT_LADDER[i + 1] } : null;
  }
  if (m.includes('max_completion_tokens') && t.tokens === 'max_completion_tokens' && !m.includes("use 'max_completion_tokens'")) return { ...t, tokens: 'max_tokens' };
  if (m.includes('max_tokens') && t.tokens === 'max_tokens') return { ...t, tokens: 'max_completion_tokens' };
  if (m.includes('response_format') && t.json) return { ...t, json: false };
  if (m.includes('temperature') && t.temperature) return { ...t, temperature: false };
  if (m.includes('seed') && t.seed) return { ...t, seed: false };
  return null;
}

/**
 * What the caller wants: a length limit, optionally a fixed temperature and
 * seed, and optionally more thinking than the minimum. `effort` is for work
 * where a quick glance gets it wrong (naming food in a photo); it is only sent
 * to models that take a reasoning setting at all.
 */
export interface Want { maxTokens: number; temperature?: number; seed?: number; effort?: 'low' | 'medium'; /** Ask the API to guarantee the reply is one JSON object. */ json?: boolean }

/**
 * The request fields for these settings. Newer models count their reasoning
 * against the limit, so they get extra room: a little when reasoning is at its
 * lowest, more when the model reasons freely.
 */
export function tuningParams(t: Tuning, want: Want): Record<string, unknown> {
  const effort = t.effort ? (want.effort ?? t.effort) : null;
  const room = effort === 'none' || effort === 'minimal' ? 400 : 2000;
  return {
    [t.tokens]: t.tokens === 'max_tokens' ? want.maxTokens : want.maxTokens + room,
    ...(t.temperature && want.temperature !== undefined ? { temperature: want.temperature } : {}),
    ...(t.seed && want.seed !== undefined ? { seed: want.seed } : {}),
    ...(effort ? { reasoning_effort: effort } : {}),
    ...(t.json && want.json ? { response_format: { type: 'json_object' } } : {}),
  };
}

const learned = new Map<string, Tuning>();
const missingUntil = new Map<string, number>();
const MISSING_MS = 60 * 60 * 1000;

export const tuningFor = (model: string) => learned.get(model) ?? startTuning(model);
export const rememberTuning = (model: string, t: Tuning) => { learned.set(model, t); };
export const markMissing = (model: string, now = Date.now()) => { missingUntil.set(model, now + MISSING_MS); };
export const isMissing = (model: string, now = Date.now()) => (missingUntil.get(model) ?? 0) > now;
export const forgetModels = () => { learned.clear(); missingUntil.clear(); };

export interface ApiError { status?: number; message?: string }

/**
 * Asks one model, adjusting settings the API rejects (up to six times).
 * `send` makes the actual request with the given extra fields.
 */
export async function askAdapting<T>(model: string, want: Want, send: (params: Record<string, unknown>) => Promise<T>): Promise<T> {
  let t = tuningFor(model);
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await send(tuningParams(t, want));
      rememberTuning(model, t);
      return r;
    } catch (e) {
      const err = e as ApiError;
      if (err?.status === 404) markMissing(model);
      const next = err?.status === 400 && attempt < 6 ? adapt(t, err.message ?? '') : null;
      if (!next) throw e;
      t = next;
    }
  }
}
