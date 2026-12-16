import { describe, it, expect, beforeEach } from 'vitest';
import { adapt, askAdapting, forgetModels, isMissing, startTuning, tuningFor, tuningParams } from './visionAsk';

const W = { maxTokens: 600, temperature: 0, seed: 7 };
const err = (status: number, message: string) => Object.assign(new Error(message), { status });

describe('settings per model', () => {
  beforeEach(() => forgetModels());
  it('starts the GPT-4 family on its known settings and newer models on the lowest reasoning effort', () => {
    expect(tuningParams(startTuning('gpt-4.1-mini'), W)).toEqual({ max_tokens: 600, temperature: 0, seed: 7 });
    expect(tuningParams(startTuning('gpt-6-luna'), W)).toEqual({ max_completion_tokens: 1000, temperature: 0, seed: 7, reasoning_effort: 'none' });
  });
  it('changes the setting the API names', () => {
    const t = startTuning('gpt-6-luna');
    expect(adapt(t, "Unsupported value: 'reasoning_effort' does not support 'none' with this model.")?.effort).toBe('minimal');
    expect(adapt(t, "Unsupported value: 'temperature' does not support 0 with this model. Only the default (1) value is supported.")?.temperature).toBe(false);
    expect(adapt(startTuning('gpt-4.1'), "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.")?.tokens).toBe('max_completion_tokens');
    expect(adapt(t, 'Unrecognized request argument supplied: seed')?.seed).toBe(false);
    expect(adapt(t, 'You exceeded your current quota')).toBeNull();
  });
  it('leaves out a temperature the caller did not ask for, and gives a freely reasoning model more room', () => {
    expect(tuningParams({ tokens: 'max_completion_tokens', temperature: true, seed: true, effort: null, json: true }, { maxTokens: 48 })).toEqual({ max_completion_tokens: 2048 });
  });
  it('asks for more thinking when the caller wants it, but only from models that take the setting', () => {
    expect(tuningParams(startTuning('gpt-5.6-luna'), { maxTokens: 600, effort: 'low' })).toEqual({ max_completion_tokens: 2600, reasoning_effort: 'low' });
    expect(tuningParams(startTuning('gpt-4.1-mini'), { maxTokens: 600, effort: 'low' })).toEqual({ max_tokens: 600 });
  });
  it('asks for guaranteed JSON when wanted, and drops the request if the model refuses it', () => {
    const t = startTuning('gpt-5.6-luna');
    expect(tuningParams(t, { maxTokens: 600, json: true })).toMatchObject({ response_format: { type: 'json_object' } });
    const next = adapt(t, "Invalid parameter: 'response_format' of type 'json_object' is not supported with this model.")!;
    expect(tuningParams(next, { maxTokens: 600, json: true })).not.toHaveProperty('response_format');
  });
  it('walks reasoning effort down to none at all, then gives up on that setting', () => {
    let t = startTuning('x'); const seen = [t.effort];
    for (let i = 0; i < 3; i++) { t = adapt(t, 'reasoning_effort is invalid')!; seen.push(t.effort); }
    expect(seen).toEqual(['none', 'minimal', 'low', null]);
    expect(adapt(t, 'reasoning_effort is invalid')).toBeNull();
  });
  it('retries with adjusted settings, then remembers what worked', async () => {
    const calls: Record<string, unknown>[] = [];
    const send = async (p: Record<string, unknown>) => {
      calls.push(p);
      if (p.reasoning_effort === 'none') throw err(400, "'reasoning_effort' does not support 'none'");
      if ('temperature' in p) throw err(400, "'temperature' does not support 0");
      return 'ok';
    };
    expect(await askAdapting('gpt-6-luna', W, send)).toBe('ok');
    expect(calls).toHaveLength(3);
    expect(tuningFor('gpt-6-luna')).toMatchObject({ effort: 'minimal', temperature: false });
    await askAdapting('gpt-6-luna', W, send);
    expect(calls).toHaveLength(4);                                // straight through the second time
  });
  it('marks a model the API does not have, and passes other errors on untouched', async () => {
    await expect(askAdapting('gpt-4.1-nano', W, async () => { throw err(404, 'The model `gpt-4.1-nano` has been deprecated'); })).rejects.toThrow('deprecated');
    expect(isMissing('gpt-4.1-nano')).toBe(true);
    await expect(askAdapting('gpt-4.1-mini', W, async () => { throw err(429, 'quota'); })).rejects.toThrow('quota');
    expect(isMissing('gpt-4.1-mini')).toBe(false);
  });
});
