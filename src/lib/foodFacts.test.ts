import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { cachedProduct, rememberProduct, clearProductCache, fetchProduct, offProductUrl } from './foodFacts';

describe('product memory', () => {
  beforeEach(() => clearProductCache());
  afterEach(() => vi.unstubAllGlobals());
  it('asks only for the fields the app uses', () => {
    expect(offProductUrl('5449000000996')).toContain('fields=product_name,brands');
    expect(offProductUrl('5449000000996')).toContain('nutriments');
  });
  it('returns a remembered product for a day, then forgets it', () => {
    rememberProduct('1', { status: 1 }, 0);
    expect(cachedProduct('1', 23 * 3600_000)).toEqual({ status: 1 });
    expect(cachedProduct('1', 25 * 3600_000)).toBeNull();
  });
  it('fetches once, then serves the same product from memory', async () => {
    const f = vi.fn(async () => ({ json: async () => ({ status: 1, product: { product_name: 'Cola' } }) }));
    vi.stubGlobal('fetch', f);
    expect((await fetchProduct('5449000000996', 1000)).cached).toBe(false);
    expect((await fetchProduct('5449000000996', 1000)).cached).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('does not remember a product that was not found', async () => {
    const f = vi.fn(async () => ({ json: async () => ({ status: 0 }) }));
    vi.stubGlobal('fetch', f);
    await fetchProduct('0000000000000', 1000); await fetchProduct('0000000000000', 1000);
    expect(f).toHaveBeenCalledTimes(2);
  });
});
