/**
 * Where the hourly shadow check leaves its evidence.
 *
 *  - system/hourlyShadow: running totals since the check began (runs, users
 *    walked, users the narrower selection would have read, users acted on,
 *    discrepancies), plus the last run. One small write per run. This is the
 *    record that says whether switching would be safe, and how much it saves.
 *  - errorReports (the admin Errors tab): one row when a run has any
 *    discrepancy, listing the users and what was done for them.
 *
 * Nothing else is written, and nothing is sent to anyone.
 */
import crypto from 'crypto';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import type { ShadowResult } from './hourlyShadow';

export async function recordShadowRun(db: Firestore, r: ShadowResult): Promise<void> {
  const ref = db.doc('system/hourlyShadow');
  const existing = await ref.get();
  await ref.set({
    ...(existing.exists ? {} : { since: FieldValue.serverTimestamp() }),
    runs: FieldValue.increment(1),
    usersWalked: FieldValue.increment(r.users),
    wouldHaveRead: FieldValue.increment(r.selected),
    actedOn: FieldValue.increment(r.acted),
    discrepancies: FieldValue.increment(r.missed.length),
    runsWithDiscrepancy: FieldValue.increment(r.missed.length ? 1 : 0),
    lastRunAt: FieldValue.serverTimestamp(),
    lastRun: { users: r.users, wouldHaveRead: r.selected, byReason: r.byReason, actedOn: r.acted, discrepancies: r.missed.length, noTimezone: r.noTimezone },
  }, { merge: true });
  if (!r.missed.length) return;

  const message = 'Hourly job shadow check: the proposed user selection would have missed someone the job acted on';
  const fingerprint = crypto.createHash('sha256').update(`${message}|`).digest('hex').slice(0, 32);
  const report = db.collection('errorReports').doc(fingerprint);
  const prior = await report.get();
  await report.set({
    message,
    stack: `${r.missed.length} user(s) this run:\n${r.missed.slice(0, 50).map((m) => `${m.id}: ${m.what.join(', ')}`).join('\n')}${r.missed.length > 50 ? `\n… and ${r.missed.length - 50} more (see the server log)` : ''}`,
    kind: 'error',
    lastUrl: '/api/notifications/process',
    lastUserAgent: 'server',
    lastSeenAt: FieldValue.serverTimestamp(),
    ...(prior.exists ? {} : { firstSeenAt: FieldValue.serverTimestamp() }),
    count: FieldValue.increment(r.missed.length),
    ...(prior.data()?.resolved ? { resolved: false, reopenedAt: FieldValue.serverTimestamp() } : { resolved: false }),
  }, { merge: true });
}
