import { describe, it, expect, beforeEach } from 'vitest';
import type OpenAI from 'openai';
import { chat, sceneModels, textModels } from './aiChat';
import { forgetModels } from './visionAsk';

const client = (handler: (b: Record<string, unknown>) => unknown) => ({ chat: { completions: { create: async (b: Record<string, unknown>) => handler(b) } } }) as unknown as OpenAI;
const err = (status: number, message: string) => Object.assign(new Error(message), { status });

describe('model lists', () => {
  it('put the current model first and the one in use today last', () => {
    expect(textModels(undefined)).toEqual(['gpt-6-luna', 'gpt-4o-mini']);
    expect(sceneModels(undefined)).toEqual(['gpt-6-luna', 'gpt-4.1']);
  });
  it('honour a setting naming one model or several', () => {
    expect(textModels('gpt-4o-mini')).toEqual(['gpt-4o-mini']);
    expect(textModels('a, b')).toEqual(['a', 'b']);
  });
});

describe('chat', () => {
  beforeEach(() => forgetModels());
  it('falls back to the next model when the first is gone, then stops asking the dead one', async () => {
    const asked: string[] = [];
    const c = client((b) => { asked.push(b.model as string); if (b.model === 'gpt-6-luna') throw err(404, 'does not exist'); return { ok: b.model }; });
    expect(await chat(c, ['gpt-6-luna', 'gpt-4o-mini'], { max_tokens: 100, messages: [] })).toEqual({ ok: 'gpt-4o-mini' });
    await chat(c, ['gpt-6-luna', 'gpt-4o-mini'], { max_tokens: 100, messages: [] });
    expect(asked).toEqual(['gpt-6-luna', 'gpt-4o-mini', 'gpt-4o-mini']);
  });
  it('sends the old family its familiar settings and the new one translated settings', async () => {
    const seen: Record<string, unknown>[] = [];
    const c = client((b) => { seen.push(b); return {}; });
    await chat(c, ['gpt-4o-mini'], { max_tokens: 900, temperature: 0.8, messages: [], response_format: { type: 'json_object' } });
    await chat(c, ['gpt-6-luna'], { max_tokens: 900, temperature: 0.8, messages: [] });
    expect(seen[0]).toMatchObject({ model: 'gpt-4o-mini', max_tokens: 900, temperature: 0.8, response_format: { type: 'json_object' } });
    expect(seen[1]).toMatchObject({ model: 'gpt-6-luna', max_completion_tokens: 1300, reasoning_effort: 'none' });
    expect(seen[1]).not.toHaveProperty('max_tokens');
  });
  it('raises the last error when no model answers', async () => {
    await expect(chat(client(() => { throw err(429, 'quota'); }), ['a', 'b'], { max_tokens: 1, messages: [] })).rejects.toThrow('quota');
  });
});
