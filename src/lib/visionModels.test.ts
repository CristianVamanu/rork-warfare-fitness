import { describe, it, expect } from 'vitest';
import { visionModels, DEFAULT_VISION_MODELS } from './visionModels';

describe('visionModels', () => {
  it('uses the default list, fastest first, when nothing is set', () => {
    expect(visionModels(undefined)).toEqual(DEFAULT_VISION_MODELS);
    expect(visionModels('  ')).toEqual(DEFAULT_VISION_MODELS);
    expect(DEFAULT_VISION_MODELS).toEqual(['gpt-5.6-luna', 'gpt-6-luna', 'gpt-4.1-mini']);
  });
  it('reads a comma-separated list in order, without blanks or repeats', () => {
    expect(visionModels('a, b ,,a')).toEqual(['a', 'b']);
  });
});
