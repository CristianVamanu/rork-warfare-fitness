/**
 * Which part of the stats cache an event can change.
 *
 * The cache (users/{uid}.statsCache) is always DERIVED from the stored
 * events: total workouts by counting them, today's calories and water by
 * summing today's events, the streak from the workout days. There are no
 * counters to drift, and a retry or duplicate cannot double count.
 *
 * It used to be derived in full after every event. But a meal can only change
 * today's calories, a water entry today's water, and a weigh-in nothing in
 * it. So, once the cache has been fully derived today:
 *   - a meal re-derives today's calories only (one query);
 *   - a water entry re-derives today's water only (one query);
 *   - a weigh-in or measurement derives nothing.
 * A workout, the first event of a new day, an unknown event type, or a cache
 * this code cannot read, still gets the full derivation, so the streak and
 * the workout count correct themselves exactly as before.
 *
 * "Fully derived today" is statsCache.fullDate, written only by the full
 * derivation. (cacheDate is also stamped by the workout transaction, so it
 * cannot be trusted for this.)
 */
export type NarrowPlan =
  | { kind: 'full' }
  | { kind: 'skip' }
  | { kind: 'sum'; eventType: 'MEAL_LOGGED' | 'WATER_LOGGED'; payloadField: 'calories' | 'amountMl'; cacheField: 'caloriesToday' | 'waterToday' };

export function narrowPlan(trigger: string | undefined, cached: { fullDate?: unknown } | null | undefined, today: string): NarrowPlan {
  if (!trigger || !cached || cached.fullDate !== today) return { kind: 'full' };
  switch (trigger) {
    case 'MEAL_LOGGED': return { kind: 'sum', eventType: 'MEAL_LOGGED', payloadField: 'calories', cacheField: 'caloriesToday' };
    case 'WATER_LOGGED': return { kind: 'sum', eventType: 'WATER_LOGGED', payloadField: 'amountMl', cacheField: 'waterToday' };
    case 'WEIGHT_RECORDED':
    case 'MEASUREMENTS_RECORDED': return { kind: 'skip' };
    default: return { kind: 'full' };
  }
}

/** The sum the full derivation computes for a set of events. */
export const sumPayload = (payloads: (Record<string, unknown> | undefined)[], field: string): number =>
  payloads.reduce((sum, p) => sum + (Number(p?.[field]) || 0), 0);

/**
 * Runs jobs for the same key one after another, and drops a job when an
 * identical one is already waiting (not yet started): the waiting one will
 * read everything the dropped one would have.
 *
 * Two meals logged a moment apart used to start two derivations at once;
 * whichever wrote last won, even if it had read before the second meal
 * existed. In order, the last one to run always reads every event.
 */
export function serialByKey() {
  const tails = new Map<string, Promise<unknown>>();
  const waiting = new Map<string, Promise<unknown>>();
  return function run<T>(key: string, kind: string, job: () => Promise<T>): Promise<T> {
    const slot = `${key}|${kind}`;
    const queued = waiting.get(slot);
    if (queued) return queued as Promise<T>;
    const prev = tails.get(key) ?? Promise.resolve();
    const mine = prev.catch(() => {}).then(() => { waiting.delete(slot); return job(); });
    waiting.set(slot, mine);
    const tail = mine.catch(() => {});
    tails.set(key, tail);
    void tail.then(() => { if (tails.get(key) === tail) tails.delete(key); });
    return mine;
  };
}
