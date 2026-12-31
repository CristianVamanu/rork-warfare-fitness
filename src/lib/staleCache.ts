/**
 * A one-value cache for a slow remote read that every request needs but that
 * rarely changes (the branding in the root layout).
 *
 * A good read is kept for `ttlMs`. A failed read is ALSO kept, for the much
 * shorter `errorTtlMs`, and answers with the last good value (or null when
 * there has never been one). Without that, a database that is down or slow
 * was asked again by every single request, and each of them sat through the
 * read's own timeout before rendering: one outage turned every page into a
 * three-second page. Callers in flight share one read.
 *
 * With `staleForMs`, a value past its `ttlMs` is still handed out at once for
 * that much longer while a fresh one is read behind it, so on a quiet site
 * the one visitor who arrives after a lull does not wait for the database.
 */
export function staleCache<T>(load: () => Promise<T>, opts: { ttlMs: number; errorTtlMs: number; staleForMs?: number; now?: () => number }): () => Promise<T | null> {
  const now = opts.now ?? Date.now;
  let entry: { until: number; promise: Promise<T | null> } | null = null;
  let lastGood: T | null = null;
  let lastGoodAt = -Infinity;
  let refreshing = false;
  return () => {
    // While a refresh runs behind a usable old value, everyone gets the old value.
    const usable = () => !!opts.staleForMs && now() < lastGoodAt + opts.ttlMs + opts.staleForMs;
    if (entry && now() < entry.until) return refreshing && usable() ? Promise.resolve(lastGood) : entry.promise;
    const mine: { until: number; promise: Promise<T | null> } = { until: now() + opts.ttlMs, promise: Promise.resolve(null) };
    mine.promise = load().then(
      (v) => { lastGood = v; lastGoodAt = now(); if (entry === mine) refreshing = false; return v; },
      () => { if (entry === mine) refreshing = false; if (entry === mine) mine.until = now() + opts.errorTtlMs; return lastGood; },
    );
    entry = mine;
    refreshing = true;
    return usable() ? Promise.resolve(lastGood) : mine.promise;
  };
}
