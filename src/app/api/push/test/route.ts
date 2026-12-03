export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/verifyAdmin';
import { sendPushToUsers } from '@/lib/pushSend';
import { apnsConfigured } from '@/lib/apns';

/**
 * "Send a test notification" in Settings: one push to the caller's own
 * devices, with the reason for each one that failed. It exists so a member
 * (or support) can tell "the phone never registered" from "the server could
 * not send" without anyone reading server logs.
 */
const last = new Map<string, number>();

export async function GET(req: NextRequest) {
  const check = await verifyAdmin(req);
  if ('error' in check) return NextResponse.json({ error: check.error }, { status: check.status });
  // Kept in Firestore, not memory: the site runs as two processes and the
  // one answering this may not be the one that sent the test.
  const app = getAdminApp();
  if (!app) return NextResponse.json({ pending: true });
  const d = await getAdminDb(app).collection('pushTests').doc(check.uid).get();
  return NextResponse.json(d.exists ? d.data() : { pending: true });
}

export async function POST(req: NextRequest) {
  const check = await verifyAdmin(req);
  if ('error' in check) return NextResponse.json({ error: check.error }, { status: check.status });
  // One test every 20 seconds per account is plenty.
  if (Date.now() - (last.get(check.uid) ?? 0) < 20_000) return NextResponse.json({ error: 'Wait a few seconds and try again.' }, { status: 429 });
  last.set(check.uid, Date.now());
  const app = getAdminApp();
  if (!app) return NextResponse.json({ error: 'Server not configured' }, { status: 500 });
  const db = getAdminDb(app);
  const snap = await db.collection('pushSubscriptions').doc(check.uid).collection('devices').get();
  const kinds = snap.docs.map((d) => (d.data().fcmToken ? (d.data().platform === 'ios' ? 'iphone' : 'android') : 'browser'));
  if (!snap.size) return NextResponse.json({ devices: 0, sent: 0, failed: 0, errors: [], kinds, apns: await apnsConfigured() });
  const payload = { title: 'Warfare Fitness', body: 'Test notification. If you can read this, reminders will reach this device.', url: '/dashboard' };
  // ?delay=1: answer now and send in 10 s, so the member can close the app
  // first. A phone shows no banner for the app that is open on screen.
  if (req.nextUrl.searchParams.get('delay') === '1') {
    const ref = db.collection('pushTests').doc(check.uid);
    await ref.set({ pending: true, at: Date.now() });
    setTimeout(() => {
      sendPushToUsers(db, [check.uid], payload)
        .then((r) => ref.set({ ...r, kinds, at: Date.now() }))
        .catch((e) => ref.set({ error: String(e?.message ?? e), at: Date.now() }));
    }, 10_000);
    return NextResponse.json({ devices: snap.size, scheduled: true, kinds, apns: await apnsConfigured() });
  }
  const r = await sendPushToUsers(db, [check.uid], payload);
  return NextResponse.json({ ...r, kinds, apns: await apnsConfigured() });
}
