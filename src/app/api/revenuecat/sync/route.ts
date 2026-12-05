export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/revenuecat/sync — "ask RevenueCat what this account holds and put
 * the membership record right" (lib/revenuecatSync). Called by the apps after
 * a purchase or a restore, and when a store membership looks out of date, so
 * access does not depend on the webhook having arrived.
 *
 * The account is the one in the verified Firebase ID token and nothing else:
 * the request body and query string are never read, so there is no user id,
 * product or "I paid" claim a caller could supply.
 */
import { NextRequest, NextResponse } from 'next/server';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { verifyAuthedNotTfaPending } from '@/lib/verifyAdmin';
import { rateLimit } from '@/lib/rateLimit';
import { hasActiveSubscription } from '@/lib/membership';
import { syncStoreMembership } from '@/lib/revenuecatSync';
import { confirmedFromRecord } from '@/lib/confirmedMembership';
import { subscriptionGrantsAccess } from '@/lib/membership';

// The waiting screen re-checks every three seconds for under a minute; this
// allows that and stops anything faster from reaching RevenueCat.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 24;

export async function POST(req: NextRequest) {
  const auth = await verifyAuthedNotTfaPending(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const uid = auth.uid;

  const app = getAdminApp();
  if (!app) return NextResponse.json({ error: 'Server not configured' }, { status: 500 });
  const db = getAdminDb(app);

  const limit = await rateLimit({ scope: 'revenuecat-sync', key: uid, windowMs: WINDOW_MS, max: MAX_PER_WINDOW });
  if (!limit.allowed) {
    // Too many checks: answer from the record as it stands, without asking RevenueCat again.
    const profile = (await db.collection('users').doc(uid).get()).data() ?? {};
    return NextResponse.json({ status: 'unconfirmed', access: hasActiveSubscription(profile), changed: false, limited: true }, { headers: { 'Retry-After': String(limit.retryAfterSeconds) } });
  }

  try {
    const r = await syncStoreMembership(db, uid);
    if (r.status === 'unconfirmed') console.warn(`[RevenueCat sync] ${uid}: not confirmed (${r.reason})`);
    // With access, the record itself goes back too, so the app can unlock on
    // this answer instead of waiting for its profile listener to deliver the
    // same change (lib/confirmedMembership). Read after the sync, from the
    // stored document: it is what the database rules will be checking.
    let membership: ReturnType<typeof confirmedFromRecord> = null;
    if (r.access) {
      const stored = (await db.collection('users').doc(uid).get()).data()?.membership;
      if (subscriptionGrantsAccess(stored)) membership = confirmedFromRecord(stored);
    }
    // The reason is for the server log; the app only needs the outcome.
    return NextResponse.json({ status: r.status, access: r.access, changed: r.changed, ...(membership ? { membership } : {}) });
  } catch (err) {
    console.error('[RevenueCat sync] failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ status: 'unconfirmed', access: false, changed: false }, { status: 502 });
  }
}
