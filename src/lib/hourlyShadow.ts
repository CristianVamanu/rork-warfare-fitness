/**
 * Shadow check for the hourly job: would a narrower selection of users have
 * been enough?
 *
 * Today the job reads every user every hour. Most hours it acts on few of
 * them: the daily rules run only at each member's own send hour, and the
 * always-on blocks only for members with a checkout in progress, a Ripz
 * challenge, or a running daily challenge. A future version could read only
 * those users.
 *
 * This does NOT change who is read or what is sent. While the job walks
 * everyone exactly as before, this records, per user:
 *   - the reasons the narrower selection would have picked them, and
 *   - whether the job actually did anything for them.
 * A user the job acted on with no reason to be selected is a discrepancy:
 * proof the narrower selection would have missed something. Every one is
 * reported. The tallies say how many users the selection would have read.
 *
 * Everything here is in memory and cannot fail the run.
 */
export type ShadowReason = 'hour' | 'checkout' | 'ripz' | 'daily';

export interface ShadowUser { id: string; timezone?: unknown; checkoutIntent?: unknown; ripzChallenge?: unknown }

/** Why the proposed selection would read this user this hour. Empty: it would not. */
export function shadowReasons(u: ShadowUser, ctx: { atSendHour: boolean; inDailyChallenge: boolean }): ShadowReason[] {
  const out: ShadowReason[] = [];
  if (ctx.atSendHour) out.push('hour');
  if (u.checkoutIntent) out.push('checkout');
  if (u.ripzChallenge) out.push('ripz');
  if (ctx.inDailyChallenge) out.push('daily');
  return out;
}

export interface ShadowResult {
  users: number;
  /** Users the proposed selection would have read. */
  selected: number;
  byReason: Record<ShadowReason, number>;
  /** Users the job did something for. */
  acted: number;
  /** Acted on, but the selection would not have read them. Must stay empty. */
  missed: { id: string; what: string[] }[];
  /** No stored time zone (treated as UTC): a targeted query cannot find these without a backfill. */
  noTimezone: number;
}

export function createShadow() {
  const reasons = new Map<string, ShadowReason[]>();
  const acted = new Map<string, Set<string>>();
  let noTimezone = 0;
  return {
    /** Once per user, before any of its work. */
    see(u: ShadowUser, ctx: { atSendHour: boolean; inDailyChallenge: boolean }): void {
      try { reasons.set(u.id, shadowReasons(u, ctx)); if (!u.timezone) noTimezone++; } catch { /* never fails the run */ }
    },
    /** At every point where the job is about to write to, or email, a user. */
    act(id: string, what: string): void {
      try { const s = acted.get(id) ?? new Set<string>(); s.add(what); acted.set(id, s); } catch { /* never fails the run */ }
    },
    result(): ShadowResult {
      const byReason: Record<ShadowReason, number> = { hour: 0, checkout: 0, ripz: 0, daily: 0 };
      let selected = 0;
      for (const r of reasons.values()) { if (r.length) selected++; for (const x of r) byReason[x]++; }
      const missed = [...acted.entries()].filter(([id]) => !(reasons.get(id)?.length)).map(([id, s]) => ({ id, what: [...s].sort() }));
      return { users: reasons.size, selected, byReason, acted: acted.size, missed, noTimezone };
    },
  };
}
