/**
 * A membership the server has just confirmed to this device, used until the
 * live profile catches up.
 *
 * After a payment the server writes the membership and says so in its answer
 * (api/revenuecat/sync, api/stripe/checkout-session). The app, though, only
 * unlocked when the same change arrived a second time through the profile
 * listener. That listener is a long-lived connection, and a phone can leave
 * it dead without telling the page: on iPhone the App Store's payment sheet
 * takes the app out of the foreground, and the connection can then sit
 * silent for the best part of a minute before it notices and reconnects.
 * The member had paid, the server had granted, and the screen still said
 * "setting up your access".
 *
 * So the server's own answer is applied at once (AuthContext overlays it on
 * the profile), and the listener is told to reconnect. It never grants
 * anything the server did not: the record comes from the server's reply for
 * the signed-in account, and every read and write is still checked by the
 * database rules against the real document.
 */
export interface ConfirmedRecord {
  status: 'active';
  /** Milliseconds; absent for a membership with no end date. */
  expiresAtMs?: number;
  source?: string; store?: string; storeProductId?: string; planId?: string; planName?: string;
  inStoreTrial?: boolean; cancelAtPeriodEnd?: boolean; stripeSubscriptionId?: string;
}
export interface Confirmed { uid: string; field: 'membership' | 'coaching'; record: ConfirmedRecord; at: number }

/** How long a confirmation is used without the live profile agreeing. */
export const CONFIRMED_TTL_MS = 10 * 60_000;

let current: Confirmed | null = null;
const listeners = new Set<() => void>();

export function confirmedMembership(): Confirmed | null { return current; }

export function setConfirmedMembership(uid: string, record: unknown, field: 'membership' | 'coaching' = 'membership', now = Date.now()): void {
  const r = parseConfirmed(record);
  if (!uid || !r) return;
  current = { uid, field, record: r, at: now };
  listeners.forEach((fn) => fn());
}

export function clearConfirmedMembership(): void {
  if (!current) return;
  current = null;
  listeners.forEach((fn) => fn());
}

export function onConfirmedMembership(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Whether a confirmation in date exists for this account's membership or coaching (for gates that run before the profile has loaded). */
export function confirmedGrantsFor(uid: string | null | undefined, now = Date.now()): boolean {
  const c = current;
  return !!c && !!uid && c.uid === uid && now - c.at <= CONFIRMED_TTL_MS && (c.record.expiresAtMs === undefined || c.record.expiresAtMs > now);
}

/** Pure: a server reply's membership, or null when it is not a usable active record. */
export function parseConfirmed(v: unknown): ConfirmedRecord | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (o.status !== 'active') return null;
  const exp = typeof o.expiresAtMs === 'number' && Number.isFinite(o.expiresAtMs) ? o.expiresAtMs : undefined;
  const str = (k: string) => (typeof o[k] === 'string' && o[k] ? { [k]: o[k] as string } : {});
  const bool = (k: string) => (typeof o[k] === 'boolean' ? { [k]: o[k] as boolean } : {});
  return {
    status: 'active', ...(exp !== undefined ? { expiresAtMs: exp } : {}),
    ...str('source'), ...str('store'), ...str('storeProductId'), ...str('planId'), ...str('planName'), ...str('stripeSubscriptionId'),
    ...bool('inStoreTrial'), ...bool('cancelAtPeriodEnd'),
  } as ConfirmedRecord;
}

/**
 * Pure: the profile the app should use. The live profile as it is, unless a
 * confirmation for this same account is in date and the live profile does
 * not yet show access; then the confirmed record is laid over that field.
 */
export function withConfirmed<P extends { membership?: unknown; coaching?: unknown }>(
  profile: P | null, uid: string | null | undefined, c: Confirmed | null, liveGrants: boolean, now = Date.now(),
): P | null {
  if (!profile || !c || !uid || c.uid !== uid || liveGrants) return profile;
  if (now - c.at > CONFIRMED_TTL_MS) return profile;
  if (c.record.expiresAtMs !== undefined && c.record.expiresAtMs <= now) return profile;
  const { expiresAtMs, ...rest } = c.record;
  const prev = (profile[c.field] && typeof profile[c.field] === 'object' ? profile[c.field] : {}) as Record<string, unknown>;
  return { ...profile, [c.field]: { ...prev, ...rest, ...(expiresAtMs !== undefined ? { expiresAt: new Date(expiresAtMs) } : { expiresAt: undefined }) } };
}

/** Server side: the fields of a stored record that the app needs, in the shape above. Null unless it is active. */
export function confirmedFromRecord(m: unknown): ConfirmedRecord | null {
  if (!m || typeof m !== 'object') return null;
  const o = m as Record<string, unknown>;
  const e = o.expiresAt as { toMillis?: () => number; toDate?: () => Date } | Date | string | number | undefined;
  const ms = !e ? undefined
    : typeof (e as { toMillis?: unknown }).toMillis === 'function' ? (e as { toMillis: () => number }).toMillis()
    : typeof (e as { toDate?: unknown }).toDate === 'function' ? (e as { toDate: () => Date }).toDate().getTime()
    : e instanceof Date ? e.getTime() : typeof e === 'number' ? e : Date.parse(String(e));
  return parseConfirmed({ ...o, expiresAtMs: typeof ms === 'number' && Number.isFinite(ms) ? ms : undefined });
}
