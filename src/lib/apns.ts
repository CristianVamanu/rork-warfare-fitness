/**
 * Sends a push straight to Apple's push service (APNs) for the iPhone app.
 *
 * The iOS app registers with APNs itself and stores the raw device token,
 * so there is no Firebase SDK in the app. Needs three values from the Apple
 * developer account, set in Admin → Integrations → Apple Push (encrypted in
 * Firestore like the other keys), or as server environment variables:
 *
 *   APNS_KEY        the .p8 push key: its text pasted as it is (line breaks
 *                   may be lost in the form; they are rebuilt), or base64
 *   APNS_KEY_ID     the key's 10-character id
 *   APPLE_TEAM_ID   the team id
 *
 * APNS_KEY_BASE64 (the older env var name) still works.
 * Without them every send reports "not configured" and nothing is deleted.
 */
import crypto from 'crypto';
import http2 from 'http2';
import { getSecret } from '@/lib/secrets';

const BUNDLE_ID = 'com.warfarefitness.app';
let cached: { token: string; at: number; sig: string } | null = null;

/** A PEM private key from whatever was pasted: full text, text without line breaks, or base64 of the file. */
export function normalizeP8(raw: string): string | null {
  let t = (raw || '').trim();
  if (!t) return null;
  if (!t.includes('BEGIN')) {
    try { const d = Buffer.from(t, 'base64').toString('utf8'); if (d.includes('BEGIN')) t = d; } catch { /* not base64 */ }
  }
  const body = t.replace(/-----BEGIN [^-]+-----/, '').replace(/-----END [^-]+-----/, '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(body) || body.length < 40) return null;
  return `-----BEGIN PRIVATE KEY-----\n${body.match(/.{1,64}/g)!.join('\n')}\n-----END PRIVATE KEY-----\n`;
}

async function config(): Promise<{ key: string; keyId: string; teamId: string } | null> {
  const [k, envB64, keyId, teamId] = await Promise.all([
    getSecret('APNS_KEY').catch(() => ''), Promise.resolve(process.env.APNS_KEY_BASE64 || ''),
    getSecret('APNS_KEY_ID').catch(() => ''), getSecret('APPLE_TEAM_ID').catch(() => ''),
  ]);
  const key = normalizeP8(k || envB64);
  if (!key || !keyId.trim() || !teamId.trim()) return null;
  return { key, keyId: keyId.trim(), teamId: teamId.trim() };
}

export async function apnsConfigured(): Promise<boolean> { return !!(await config()); }

/** Provider token: valid for an hour at Apple, reused here for 40 minutes. Throws on a bad key. */
function providerToken(c: { key: string; keyId: string; teamId: string }): string {
  const sig = `${c.keyId}|${c.teamId}|${c.key.length}`;
  if (cached && cached.sig === sig && Date.now() - cached.at < 40 * 60_000) return cached.token;
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = b64({ alg: 'ES256', kid: c.keyId }), body = b64({ iss: c.teamId, iat: Math.floor(Date.now() / 1000) });
  const s = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: c.key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  cached = { token: `${head}.${body}.${s}`, at: Date.now(), sig };
  return cached.token;
}

/** For Admin → Integrations → Test: the key parses and signs. Does not contact Apple. */
export async function testApnsKey(): Promise<string> {
  const c = await config();
  if (!c) throw new Error('Add the key (.p8 text), the Key ID and the Team ID first.');
  providerToken(c);
  return `Key ${c.keyId} for team ${c.teamId} is valid and signs. Send a test notification from Settings on an iPhone to confirm delivery.`;
}

/** Resolves 'ok', 'dead' (Apple no longer knows the token: delete it) or an error string. */
export async function sendApns(deviceToken: string, payload: { title: string; body: string; url?: string }): Promise<'ok' | 'dead' | string> {
  const c = await config();
  if (!c) return 'APNs not configured';
  let token: string;
  try { token = providerToken(c); } catch (e) { return `APNs key invalid: ${(e as Error).message}`; }
  // TestFlight and App Store builds use Apple's production service. A key
  // created for the other environment, or a development build, gets
  // BadEnvironmentKeyInToken there: try the sandbox once. A sandbox failure
  // never deletes the token, since production is where it belongs.
  const r = await sendVia('https://api.push.apple.com', deviceToken, payload, token);
  if (typeof r === 'string' && r.includes('BadEnvironmentKeyInToken')) {
    const s = await sendVia('https://api.sandbox.push.apple.com', deviceToken, payload, token);
    if (s === 'ok') return 'ok';
    return `${r} (the key's environment does not match: set it to Sandbox & Production at Apple)`;
  }
  return r;
}

function sendVia(host: string, deviceToken: string, payload: { title: string; body: string; url?: string }, token: string): Promise<'ok' | 'dead' | string> {
  return new Promise((resolve) => {
    let done = false; const finish = (v: 'ok' | 'dead' | string) => { if (!done) { done = true; resolve(v); } };
    let client: http2.ClientHttp2Session;
    try { client = http2.connect(host); } catch (e) { return finish(`APNs connect: ${(e as Error).message}`); }
    client.on('error', (e) => finish(`APNs: ${e.message}`));
    const req = client.request({
      ':method': 'POST', ':path': `/3/device/${deviceToken}`,
      authorization: `bearer ${token}`, 'apns-topic': BUNDLE_ID, 'apns-push-type': 'alert', 'apns-priority': '10',
      // Keep trying for an hour if the phone is briefly offline or asleep.
      'apns-expiration': String(Math.floor(Date.now() / 1000) + 3600),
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
    req.end(JSON.stringify({ aps: { alert: { title: payload.title, body: payload.body }, sound: 'default', 'interruption-level': 'active' }, ...(payload.url ? { url: payload.url } : {}) }));
  });
}
