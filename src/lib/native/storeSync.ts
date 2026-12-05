/**
 * Asks the server to check this account's store subscription with RevenueCat
 * and put the membership record right (api/revenuecat/sync). The server takes
 * the account from the sign-in token; nothing about the purchase is sent.
 *
 * Returns null when the server could not be reached or would not answer:
 * callers treat that as "not confirmed yet", never as "no subscription".
 */
import { getIdToken } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { setConfirmedMembership } from '@/lib/confirmedMembership';

export interface StoreSync { status: 'active' | 'none' | 'unconfirmed'; access: boolean }

export async function syncMembershipFromServer(timeoutMs = 10_000): Promise<StoreSync | null> {
  const user = auth.currentUser;
  if (!user) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const token = await getIdToken(user);
    const res = await fetch('/api/revenuecat/sync', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, signal: ctrl.signal });
    if (!res.ok) return null;
    const body = (await res.json()) as Partial<StoreSync> & { membership?: unknown };
    if (body.status !== 'active' && body.status !== 'none' && body.status !== 'unconfirmed') return null;
    // The server's confirmed record unlocks the app now; the profile listener
    // catches up behind it. Only for the account that asked.
    if (body.access === true && body.membership && auth.currentUser?.uid === user.uid) setConfirmedMembership(user.uid, body.membership);
    return { status: body.status, access: body.access === true };
  } catch { return null; } finally { clearTimeout(timer); }
}

const CHECKED_KEY = 'wf:store-sync-checked';

/** True the first time it is asked for this account in this app session; false after. */
export function firstStoreCheckThisSession(uid: string): boolean {
  try {
    if (sessionStorage.getItem(CHECKED_KEY) === uid) return false;
    sessionStorage.setItem(CHECKED_KEY, uid);
    return true;
  } catch { return false; } // storage blocked: never check on a loop
}

/**
 * Whether opening the app should ask the server to check this account once.
 * Not every launch for every member: only where a store membership may be
 * out of date. `expiresAtMs` is the record's end date, if it has one.
 */
export function storeCheckWorthwhile(o: { paying: boolean; staff: boolean; source?: string; expiresAtMs: number | null; storeSignup: boolean; inApp: boolean; now: number }): boolean {
  if (o.paying || o.staff) return false;
  // A store membership that ran out in the last 30 days: a renewal may have been missed.
  if (o.source === 'google_play' && o.expiresAtMs !== null && o.now - o.expiresAtMs < 30 * 86_400_000) return true;
  // An account made in the store apps that has never had a membership: a first purchase may have been missed.
  return o.inApp && o.storeSignup && !o.source;
}
