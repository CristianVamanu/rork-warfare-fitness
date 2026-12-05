/**
 * Has this account already had the app tour?
 *
 * "Seen" used to be a flag in the browser's storage only. That made it once
 * per DEVICE: a new account on a phone or browser where anyone had finished
 * the tour before never got it, and a member got it again on each new device.
 * It is now recorded on the account (users/{uid}.appTourSeenAt).
 *
 * Accounts made before that field existed have nothing on record, so for
 * them the old device flag still counts; otherwise every existing member
 * would be shown the tour again.
 */
export const TOUR_ACCOUNT_SINCE = Date.UTC(2026, 11, 5);

export function tourAlreadySeen(o: { accountSeen: boolean; deviceDone: boolean; createdAt: unknown }): boolean {
  if (o.accountSeen) return true;
  if (!o.deviceDone) return false;
  const c = o.createdAt as { toDate?: () => Date } | string | number | Date | null | undefined;
  const d = !c ? null : typeof (c as { toDate?: unknown }).toDate === 'function' ? (c as { toDate: () => Date }).toDate() : new Date(c as string | number | Date);
  // No readable creation date: treat as an older account and trust the device.
  if (!d || isNaN(d.getTime())) return true;
  return d.getTime() < TOUR_ACCOUNT_SINCE;
}
