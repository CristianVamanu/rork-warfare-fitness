/**
 * Product lookups against Open Food Facts, shared by the barcode scanner and
 * the food-photo analyser.
 *
 * Two things keep it quick. Only the fields the app shows are requested (a
 * full product record can run to hundreds of kilobytes). And a product that
 * was found is remembered in this server process for a day, so the second scan
 * of the same item, by anyone, does not go out to the network at all. Misses
 * are not remembered: products get added to the database.
 */
export const OFF_FIELDS = ['product_name', 'brands', 'nutriscore_grade', 'nova_group', 'ecoscore_grade', 'additives_tags', 'labels_tags', 'ingredients_text',
  'serving_quantity', 'serving_size', 'product_quantity', 'nutrient_levels', 'nutriments'].join(',');

export const offProductUrl = (code: string) => `https://world.openfoodfacts.org/api/v0/product/${code}.json?fields=${OFF_FIELDS}`;

const TTL_MS = 24 * 60 * 60 * 1000, MAX_ENTRIES = 2000;
const cache = new Map<string, { at: number; data: unknown }>();

export function cachedProduct(code: string, now = Date.now()): unknown | null {
  const hit = cache.get(code);
  if (!hit) return null;
  if (now - hit.at > TTL_MS) { cache.delete(code); return null; }
  return hit.data;
}
export function rememberProduct(code: string, data: unknown, now = Date.now()): void {
  // Oldest out first; a Map keeps insertion order.
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
  cache.set(code, { at: now, data });
}
export const clearProductCache = () => cache.clear();

/** Fetches one product. Resolves the parsed reply (status 1 = found), from memory when it has been seen. */
export async function fetchProduct<T extends { status?: number; product?: unknown }>(code: string, timeoutMs: number): Promise<{ data: T; cached: boolean }> {
  const seen = cachedProduct(code) as T | null;
  if (seen) return { data: seen, cached: true };
  const res = await fetch(offProductUrl(code), { headers: { 'User-Agent': 'WarfareFitness/1.0' }, signal: AbortSignal.timeout(timeoutMs) });
  const data = await res.json() as T;
  if (data.status === 1 && data.product) rememberProduct(code, data);
  return { data, cached: false };
}
