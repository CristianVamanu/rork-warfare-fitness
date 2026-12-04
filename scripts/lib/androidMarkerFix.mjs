/**
 * Which user documents the Android sign-up marker fix may touch, and what a
 * fixed account then gets. Pure, so it is unit-tested
 * (src/lib/androidMarkerFix.test.ts) exactly as the script runs it.
 *
 * Background: on 4 Dec 2026, between the deploy of commit e8f5b2b (09:02 UTC
 * build) and 25d080a, accounts created inside the Android app were written
 * `signupPlatform: 'android'`, which held them to a Google Play trial that
 * Play refused to sell. The marker was introduced that day, so EVERY 'android'
 * marker comes from that window; an account created outside it is reported
 * and left alone, because that should not exist.
 */

export const WINDOW_START = Date.parse('2026-12-04T00:00:00Z');
export const WINDOW_END = Date.parse('2026-12-05T00:00:00Z');

const toMs = (v) => {
  if (!v) return null;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.toDate === 'function') return v.toDate().getTime();
  if (typeof v._seconds === 'number') return v._seconds * 1000;
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
};

/**
 * @returns {{ action: 'fix' | 'skip' | 'review', reason: string }}
 *   fix: remove signupPlatform (and nothing else);
 *   review: an 'android' marker outside the window, left for a person to look at.
 */
export function classify(data) {
  if (!data || data.signupPlatform !== 'android') return { action: 'skip', reason: 'no android marker' };
  const created = toMs(data.createdAt);
  if (created == null) return { action: 'review', reason: 'android marker but no createdAt' };
  if (created < WINDOW_START || created >= WINDOW_END) return { action: 'review', reason: `android marker on an account created ${new Date(created).toISOString()}` };
  return { action: 'fix', reason: 'android marker from 4 Dec' };
}

/** What a fixed account is entitled to under the current membership settings, for the report. */
export function accessAfterFix(data, cfg, now = Date.now()) {
  const m = data?.membership ?? {};
  const c = data?.coaching ?? {};
  const active = (r) => r?.status === 'active' && (!(toMs(r.expiresAt)) || toMs(r.expiresAt) + 3 * 86400000 > now);
  if (active(m) || active(c)) return { kind: 'paying', detail: `subscription active (${m.source ?? c.source ?? 'stripe'}), unchanged` };
  if (!cfg?.enabled) return { kind: 'open', detail: 'membership switched off: full access' };
  const days = Number(cfg.trialDays ?? 0);
  if (cfg.paidTrialEnabled || cfg.cardUpFrontTrial) return { kind: 'card-trial', detail: `card-up-front trial (${days} days) via checkout; program preview ${days} days` };
  const created = toMs(data.createdAt);
  if (!days || created == null) return { kind: 'none', detail: 'no trial configured' };
  const left = Math.ceil((created + days * 86400000 - now) / 86400000);
  return left > 0 ? { kind: 'free-trial', detail: `no-card trial, ${left} day(s) left` } : { kind: 'expired', detail: 'no-card trial window over' };
}
