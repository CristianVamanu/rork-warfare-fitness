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
 */
export function staleCache<T>(load: () => Promise<T>, opts: { ttlMs: number; errorTtlMs: number; now?: () => number }): () => Promise<T | null> {
  const now = opts.now ?? Date.now;
  let entry: { until: number; promise: Promise<T | null> } | null = null;
  let lastGood: T | null = null;
  return () => {
    if (entry && now() < entry.until) return entry.promise;
    const mine: { until: number; promise: Promise<T | null> } = { until: now() + opts.ttlMs, promise: Promise.resolve(null) };
    mine.promise = load().then(
      (v) => { lastGood = v; return v; },
      () => { if (entry === mine) mine.until = now() + opts.errorTtlMs; return lastGood; },
    );
    entry = mine;
    return mine.promise;
  };
}
