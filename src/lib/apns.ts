/**
 * Sends a push straight to Apple's push service (APNs) for the iPhone app.
 *
 * The iOS app registers with APNs itself and stores the raw device token,
 * so there is no Firebase SDK in the app. Needs three values from the Apple
 * developer account, set as server environment variables:
 *
 *   APNS_KEY_BASE64  the .p8 push key file, base64-encoded
 *   APNS_KEY_ID      the key's 10-character id
 *   APPLE_TEAM_ID    the team id
 *
 * Without them every send reports "not configured" and nothing is deleted.
 */
import crypto from 'crypto';
import http2 from 'http2';

const BUNDLE_ID = 'com.warfarefitness.app';
let cached: { token: string; at: number } | null = null;

export function apnsConfigured(): boolean {
  return !!(process.env.APNS_KEY_BASE64 && process.env.APNS_KEY_ID && process.env.APPLE_TEAM_ID);
}

/** Provider token: valid for an hour at Apple, reused here for 40 minutes. */
function providerToken(): string {
  if (cached && Date.now() - cached.at < 40 * 60_000) return cached.token;
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = b64({ alg: 'ES256', kid: process.env.APNS_KEY_ID }), body = b64({ iss: process.env.APPLE_TEAM_ID, iat: Math.floor(Date.now() / 1000) });
  const key = Buffer.from(process.env.APNS_KEY_BASE64 as string, 'base64').toString('utf8');
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  cached = { token: `${head}.${body}.${sig}`, at: Date.now() };
  return cached.token;
}

/** Resolves 'ok', 'dead' (Apple no longer knows the token: delete it) or an error string. */
export function sendApns(deviceToken: string, payload: { title: string; body: string; url?: string }): Promise<'ok' | 'dead' | string> {
  if (!apnsConfigured()) return Promise.resolve('APNs not configured');
  return new Promise((resolve) => {
    let done = false; const finish = (v: 'ok' | 'dead' | string) => { if (!done) { done = true; resolve(v); } };
    let client: http2.ClientHttp2Session;
    try { client = http2.connect('https://api.push.apple.com'); } catch (e) { return finish(`APNs connect: ${(e as Error).message}`); }
    client.on('error', (e) => finish(`APNs: ${e.message}`));
    const req = client.request({
      ':method': 'POST', ':path': `/3/device/${deviceToken}`,
      authorization: `bearer ${providerToken()}`, 'apns-topic': BUNDLE_ID, 'apns-push-type': 'alert', 'apns-priority': '10',
    });
    let status = 0, data = '';
    req.on('response', (h) => { status = Number(h[':status']) || 0; });
    req.on('data', (c) => { data += c; });
    req.on('end', () => {
      client.close();
      if (status === 200) return finish('ok');
      let reason = ''; try { reason = JSON.parse(data).reason || ''; } catch { /* no body */ }
      finish(status === 410 || reason === 'BadDeviceToken' || reason === 'Unregistered' ? 'dead' : `APNs ${status} ${reason}`);
    });
    req.on('error', (e) => { client.close(); finish(`APNs: ${e.message}`); });
    req.setTimeout(10_000, () => { req.close(); client.close(); finish('APNs timeout'); });
    req.end(JSON.stringify({ aps: { alert: { title: payload.title, body: payload.body }, sound: 'default' }, ...(payload.url ? { url: payload.url } : {}) }));
  });
}
