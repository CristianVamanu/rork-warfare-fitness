/**
 * Push notifications inside the native iOS/Android apps.
 *
 * Browsers and the PWA use Web Push with our VAPID keys (pushNotifications.ts).
 * A native web view has no push service for that, so the apps register with
 * Firebase Cloud Messaging through @capacitor/push-notifications and store
 * the FCM token next to the web subscriptions, at
 * pushSubscriptions/{uid}/devices/{deviceId} with `fcmToken` instead of
 * `subscription`. pushSend.ts sends to whichever kind a device document has,
 * so every existing notification reaches the apps with no other change.
 */
import { doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { isNativeApp, nativePlatform } from '@/lib/native/health';

type Mod = typeof import('@capacitor/push-notifications');
let cached: { M: Mod } | null = null;
// Plain-object wrapper: the plugin is a Capacitor proxy and must never be the
// value a promise resolves to (the `.then` probe becomes a native call).
async function load(): Promise<{ M: Mod }> {
  if (!cached) cached = { M: await import('@capacitor/push-notifications') };
  return cached;
}

const TOKEN_KEY = 'wf.nativePushToken';
const DEVICE_KEY = 'wf.nativeDeviceId';
// Set when the member switches notifications off, so an app start does not switch them back on.
const OFF_KEY = 'wf.nativePushOff';
// One document per install, not per platform: a phone and a tablet on the
// same account must not overwrite each other's token.
function deviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = `native-${nativePlatform()}-${(crypto.randomUUID?.() || Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 16)}`;
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch { return `native-${nativePlatform()}`; }
}

export async function nativePushEnabled(): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    const { M } = await load();
    const perm = await M.PushNotifications.checkPermissions();
    return perm.receive === 'granted' && !!localStorage.getItem(TOKEN_KEY);
  } catch { return false; }
}

/** Asks for permission, registers with FCM/APNs and stores the token. */
export async function nativePushEnable(userId: string): Promise<boolean> {
  if (!isNativeApp()) return false;
  const { M } = await load();
  const { PushNotifications } = M;
  let perm = await PushNotifications.checkPermissions();
  if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') perm = await PushNotifications.requestPermissions();
  if (perm.receive !== 'granted') return false;

  const token = await new Promise<string | null>((resolve) => {
    let settled = false;
    const handles: { remove: () => Promise<void> }[] = [];
    // Resolve once and drop the listeners, so toggling repeatedly does not
    // stack registration callbacks.
    const done = (t: string | null) => {
      if (settled) return;
      settled = true;
      handles.forEach((h) => h.remove().catch(() => {}));
      resolve(t);
    };
    PushNotifications.addListener('registration', (t) => done(t.value)).then((h) => handles.push(h)).catch(() => done(null));
    PushNotifications.addListener('registrationError', () => done(null)).then((h) => handles.push(h)).catch(() => done(null));
    PushNotifications.register().catch(() => done(null));
    setTimeout(() => done(null), 15_000);
  });
  if (!token) return false;

  await setDoc(doc(db, 'pushSubscriptions', userId, 'devices', deviceId()), {
    userId,
    fcmToken: token,
    platform: nativePlatform(),
    updatedAt: serverTimestamp(),
  });
  try { localStorage.setItem(TOKEN_KEY, token); localStorage.removeItem(OFF_KEY); } catch { /* private mode */ }
  return true;
}

/**
 * Runs on every app start. A phone that already allowed notifications gets
 * its token stored again for whoever is signed in now: tokens change, and
 * before this a changed token (or a different account on the same phone)
 * silently stopped receiving anything until the switch was toggled by hand.
 * Never shows a permission prompt.
 */
export async function nativePushRefresh(userId: string): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const { M } = await load();
    const perm = await M.PushNotifications.checkPermissions();
    if (perm.receive !== 'granted') return;
    if (localStorage.getItem(OFF_KEY)) return;
    await nativePushEnable(userId);
  } catch { /* next start tries again */ }
}

/** Sign-out: this phone stops receiving the account's notifications. */
export async function nativePushDetach(userId: string): Promise<void> {
  if (!isNativeApp()) return;
  await deleteDoc(doc(db, 'pushSubscriptions', userId, 'devices', deviceId())).catch(() => {});
  try { localStorage.removeItem(TOKEN_KEY); } catch { /* noop */ }
}

export async function nativePushDisable(userId: string): Promise<void> {
  if (!isNativeApp()) return;
  try { const { M } = await load(); await M.PushNotifications.unregister(); } catch { /* noop */ }
  await deleteDoc(doc(db, 'pushSubscriptions', userId, 'devices', deviceId())).catch(() => {});
  try { localStorage.removeItem(TOKEN_KEY); localStorage.setItem(OFF_KEY, '1'); } catch { /* noop */ }
}

/**
 * Routes a tapped notification to its URL and surfaces one received while the
 * app is open. Call once per app session; returns a cleanup function.
 */
export function nativePushListen(onOpenUrl: (url: string) => void, onForeground?: (title: string, body: string) => void): () => void {
  if (!isNativeApp()) return () => {};
  let cancelled = false;
  const handles: { remove: () => Promise<void> }[] = [];
  load().then(async ({ M }) => {
    if (cancelled) return;
    handles.push(await M.PushNotifications.addListener('pushNotificationActionPerformed', (a) => {
      const url = (a.notification.data as Record<string, string> | undefined)?.url;
      if (url) onOpenUrl(url);
    }));
    handles.push(await M.PushNotifications.addListener('pushNotificationReceived', (n) => {
      onForeground?.(n.title || 'Warfare Fitness', n.body || '');
    }));
  }).catch(() => {});
  return () => { cancelled = true; handles.forEach((h) => h.remove().catch(() => {})); };
}
