import { describe, it, expect } from 'vitest';
import { isChunkLoadError } from './ChunkErrorReloader';

describe('isChunkLoadError', () => {
  it('recognises the stale-build failures', () => {
    const named = new Error('x'); named.name = 'ChunkLoadError';
    expect(isChunkLoadError(named)).toBe(true);
    expect(isChunkLoadError(new Error('Loading chunk 4139 failed.'))).toBe(true);
    expect(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'call')"))).toBe(true);
  });
  it('leaves ordinary errors alone', () => {
    expect(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'name')"))).toBe(false);
    expect(isChunkLoadError(new Error('Network request failed'))).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
  });
});
