import { PLAY_STORE_URL, androidStoreUrl } from '@/lib/storeLinks';
import { Resend } from 'resend';
import { getSecret } from './secrets';
import { emailKindAllowed, resolveEmailProvider, parseFromAddress, type EmailKind, type EmailControls, type EmailProvider } from './emailControls';

/** Resolves a Resend client from the admin-configured API key. Returns null
 * (rather than throwing) when unset, so every email call site can just
 * no-op gracefully instead of every caller needing its own guard. */
async function getResendClient(): Promise<Resend | null> {
  const apiKey = await getSecret('RESEND_API_KEY');
  if (!apiKey) return null;
  return new Resend(apiKey);
}

/**
 * The admin's email settings from system/config: which provider sends, and
 * which kinds may go out. Read once a minute per worker; a null result
 * (no admin app, read failed) means "no controls", so mail still flows.
 */
const CONTROLS_TTL_MS = 60_000;
let controlsCache: { at: number; value: { provider: EmailProvider; controls: EmailControls | null } } | null = null;
export function clearEmailControlsCache() { controlsCache = null; }
async function loadEmailSettings(): Promise<{ provider: EmailProvider; controls: EmailControls | null }> {
  if (controlsCache && Date.now() - controlsCache.at < CONTROLS_TTL_MS) return controlsCache.value;
  let value: { provider: EmailProvider; controls: EmailControls | null } = { provider: 'resend', controls: null };
  try {
    const { getAdminApp, getAdminDb } = await import('./firebase-admin');
    const app = getAdminApp();
    if (app) {
      const snap = await getAdminDb(app).collection('system').doc('config').get();
      const data = (snap.exists ? snap.data() : null) as { emailProvider?: unknown; emailControls?: EmailControls } | null;
      value = { provider: resolveEmailProvider(data?.emailProvider), controls: data?.emailControls ?? null };
    }
  } catch (err) {
    console.error('[email] Could not read email settings, sending with defaults:', err);
  }
  controlsCache = { at: Date.now(), value };
  return value;
}

/** One log row per successful send and a counter per kind: what the Emails tab shows. Never the body. */
async function recordSend(kind: EmailKind | undefined, to: string, subject: string, provider: EmailProvider) {
  try {
    const { getAdminApp, getAdminDb } = await import('./firebase-admin');
    const app = getAdminApp();
    if (!app) return;
    const { FieldValue } = await import('firebase-admin/firestore');
    const db = getAdminDb(app);
    await db.collection('system').doc('emailStats').set({ kinds: { [kind ?? 'other']: FieldValue.increment(1) } }, { merge: true });
    await db.collection('emailLog').add({ at: FieldValue.serverTimestamp(), kind: kind ?? 'other', to, subject, provider });
  } catch { /* a missed log line is not a missed email */ }
}

/**
 * Brevo's transactional API. Same shape as Resend from the caller's side:
 * throws with a statusCode on failure so the retry logic below applies.
 */
async function sendViaBrevo(apiKey: string, from: string, opts: { to: string; subject: string; html: string; unsubscribeUrl?: string }) {
  const sender = parseFromAddress(from);
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: sender.name ? { name: sender.name, email: sender.email } : { email: sender.email },
      to: [{ email: opts.to }],
      subject: opts.subject,
      htmlContent: opts.html,
      ...(opts.unsubscribeUrl ? {
        headers: {
          'List-Unsubscribe': `<${opts.unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      } : {}),
    }),
  });
  if (!res.ok) {
    const err = new Error(`Brevo responded ${res.status}: ${(await res.text()).slice(0, 200)}`) as Error & { statusCode: number };
    err.statusCode = res.status;
    throw err;
  }
}

/**
 * Records a send failure where someone will actually see it.
 *
 * Every failure here used to be a console.error and nothing else. The daily
 * digest reads `errorReports` (client-side errors), never the server's stdout,
 * so a Resend outage or a blown rate limit produced no signal anywhere — while
 * password resets, 2FA codes, trial-ending reminders and dunning mail silently
 * stopped arriving. Writing into the same collection the digest already reads
 * means a mail problem shows up in the morning email instead of in nothing.
 *
 * Deliberately best-effort and never throws: the caller is already handling a
 * failure, and a logging problem must not become a second one. Note it stores
 * the recipient and subject but never the body — those carry reset links and
 * one-time codes.
 */
async function recordFailure(to: string, subject: string, reason: string) {
  try {
    const { getAdminApp, getAdminDb } = await import('./firebase-admin');
    const app = getAdminApp();
    if (!app) return;
    const { FieldValue } = await import('firebase-admin/firestore');
    const crypto = await import('crypto');

    // Same document shape as /api/client-error, because the digest reads this
    // collection with orderBy('lastSeenAt') — and Firestore silently omits
    // documents that lack the ordered field. A row written without
    // lastSeenAt/count would sit in the collection forever and never once
    // appear in the digest, which is the entire point of writing it.
    //
    // Fingerprinted on the reason, not the recipient: a Resend outage during
    // the notification sweep is ONE problem, and it should read as one row
    // with a count of 400 rather than 400 rows that bury everything else.
    const message = `Email send failed: ${reason.slice(0, 200)}`;
    const fingerprint = crypto.createHash('sha256').update(`email|${message}`).digest('hex').slice(0, 32);
    const ref = getAdminDb(app).collection('errorReports').doc(fingerprint);
    const existing = await ref.get();

    await ref.set({
      message,
      kind: 'email',
      // The subject names which mail stopped arriving — "sign-in code" and
      // "achievement unlocked" are very different emergencies. Never the
      // body: these carry reset links and one-time codes.
      lastSubject: subject,
      lastRecipient: to,
      lastSeenAt: FieldValue.serverTimestamp(),
      ...(existing.exists ? {} : { firstSeenAt: FieldValue.serverTimestamp() }),
      count: FieldValue.increment(1),
      ...(existing.data()?.resolved ? { resolved: false, reopenedAt: FieldValue.serverTimestamp() } : { resolved: false }),
    }, { merge: true });
  } catch (err) {
    console.error('[email] Could not record send failure:', err);
  }
}

/** Retry only what retrying can fix: rate limits and transient server errors. */
function isRetryable(err: unknown): boolean {
  const status = (err as { statusCode?: number; status?: number })?.statusCode
    ?? (err as { status?: number })?.status;
  if (status === 429) return true;
  if (typeof status === 'number' && status >= 500) return true;
  // Network-level failures surface with no status at all.
  return status === undefined;
}

export async function sendEmail(opts: {
  to: string;
  subject: string;
  html: string;
  /**
   * Present on every MARKETING email. Adds the List-Unsubscribe headers
   * (RFC 2369 / 8058) so Gmail and Apple Mail show their own one-click
   * Unsubscribe next to the sender — the difference between an unsubscribe
   * and a spam report. Transactional mail leaves it out.
   */
  unsubscribeUrl?: string;
  /**
   * Which of the admin's switches governs this send (lib/emailControls).
   * A kind the admin has turned off is skipped quietly: false, no failure
   * row. Untagged sends always go, so nothing old breaks.
   */
  kind?: EmailKind;
}): Promise<boolean> {
  if (!opts.to) return false;
  const settings = await loadEmailSettings();
  if (opts.kind && !emailKindAllowed(settings.controls, opts.kind)) {
    console.info(`[email] "${opts.kind}" is switched off — skipped "${opts.subject}" to ${opts.to}`);
    return false;
  }

  const provider = settings.provider;
  const brevoKey = provider === 'brevo' ? await getSecret('BREVO_API_KEY') : '';
  const client = provider === 'resend' ? await getResendClient() : null;
  if (provider === 'brevo' ? !brevoKey : !client) {
    const msg = provider === 'brevo' ? 'BREVO_API_KEY not configured' : 'RESEND_API_KEY not configured';
    console.warn(`[email] ${msg} — skipped "${opts.subject}" to ${opts.to}`);
    await recordFailure(opts.to, opts.subject, msg);
    return false;
  }
  const from = (await getSecret('RESEND_FROM_EMAIL')) || 'Warfare Fitness <onboarding@resend.dev>';

  // One retry, after a short pause. Resend's rate limit is per-second, so a
  // brief wait genuinely clears it — most of what fails here is a burst from
  // the notification sweep rather than anything actually broken.
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (client) {
        await client.emails.send({
          from, to: opts.to, subject: opts.subject, html: opts.html,
          ...(opts.unsubscribeUrl ? {
            headers: {
              'List-Unsubscribe': `<${opts.unsubscribeUrl}>`,
              'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
            },
          } : {}),
        });
      } else {
        await sendViaBrevo(brevoKey, from, opts);
      }
      await recordSend(opts.kind, opts.to, opts.subject, provider);
      return true;
    } catch (err) {
      lastErr = err;
      if (attempt === 0 && isRetryable(err)) {
        await new Promise((r) => setTimeout(r, 1100));
        continue;
      }
      break;
    }
  }

  const reason = lastErr instanceof Error ? lastErr.message : String(lastErr);
  console.error('[email] Send failed:', lastErr);
  await recordFailure(opts.to, opts.subject, reason);
  return false;
}

/**
 * Who the mail is from, for the header block.
 *
 * Accepts a bare string so the twelve templates and their thirteen call sites
 * did not all have to change at once, and an object where a logo is available.
 * Every call site already reads system/config for `appName`, and `logoUrl`
 * lives in that same document — so passing the logo costs no extra read.
 */
export type EmailBrand = string | { name: string; logoUrl?: string | null };

function brandOf(brand: EmailBrand): { name: string; logoUrl: string | null } {
  return typeof brand === 'string'
    ? { name: brand, logoUrl: null }
    : { name: brand.name, logoUrl: brand.logoUrl || null };
}

/** The email palette: the app's light theme. One place, so every template and helper agrees. */
const E = { ground: '#FFF9EE', card: '#FFFFFF', line: '#E9DFD0', ink: '#2B1B12', body: '#5E5148', mute: '#8A7B6F', faint: '#A8998B', amber: '#B36F00' } as const;
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO_FONT = "'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace";

/**
 * Shared shell — the login screen's treatment, rebuilt for email.
 *
 * WHY TABLES AND INLINE STYLES. Outlook on Windows renders mail through Word,
 * which has no flexbox, no grid, and unreliable padding on divs. The previous
 * shell was nested divs with padding, which is exactly the shape Word mangles.
 * Everything structural here is a table with explicit widths, every style is
 * inline, and `bgcolor` is set alongside the CSS background so a client that
 * drops one still gets the intended ground.
 *
 * WHY ONE LIGHT PALETTE. The email is the app's light theme: a cream ground,
 * a white card, dark brown text, the orange for the one button. An earlier
 * version was dark throughout, and before that a dark band over a white
 * body; mail clients recolour mail to suit the reader's theme (Gmail on
 * Android lightened the dark one and turned its gold button brown, Gmail on
 * iOS inverted the two-tone one into a mess). Two near-identical light tones
 * are the safest ground there is: left alone they read as designed, and a
 * client that inverts them for its dark mode inverts both to dark together.
 * Orange is never used as a text colour on the card (too pale on white);
 * links and accents in text use a deep amber.
 *
 * WHAT IS DELIBERATELY MISSING. No background image (Outlook needs VML for
 * that), no web font (they do not load), no gradient, no shadow, no store
 * badge images. Rounded corners degrade to square in Outlook, which is fine.
 *
 * THE LOGO IS NEVER LOAD-BEARING. Most clients block remote images until the
 * reader allows them, so the wordmark below it is real text, not part of the
 * image, and the img carries alt text. An email with images off still reads
 * correctly and still looks deliberate.
 *
 * `preheader` is the grey line inboxes show next to the subject. Left empty it
 * shows whatever text comes first, which is usually the wrong thing.
 */
function shell(brand: EmailBrand, bodyHtml: string, preheader = ''): string {
  const { name: appName, logoUrl } = brandOf(brand);
  const safeName = escapeHtml(appName);

  const logoBlock = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" width="56" height="56" alt="${safeName}"
           style="display:block;width:56px;height:56px;border-radius:14px;border:0;margin:0 auto;">`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${safeName}</title>
</head>
<body style="margin:0;padding:0;background-color:${E.ground};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${E.ground}" style="background-color:${E.ground};margin:0;padding:0;">
  <tr>
    <td align="center" style="padding:28px 14px;font-family:${FONT};">

      <table role="presentation" width="520" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:520px;">

        <!-- Brand: the logo and the name as real text, on the cream ground. -->
        <tr>
          <td align="center" style="padding:0 0 18px;">
            ${logoBlock}
            <div style="margin:${logoUrl ? '10px' : '0'} 0 0;font-size:13px;font-weight:800;letter-spacing:0.14em;color:${E.ink};text-transform:uppercase;">${safeName}</div>
          </td>
        </tr>

        <!-- The card. -->
        <tr>
          <td bgcolor="${E.card}" style="background-color:${E.card};border:1px solid ${E.line};border-radius:22px;padding:28px 24px 30px;">
            ${bodyHtml}
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td align="center" style="padding:18px 8px 0;">
            <p style="margin:0;font-size:12px;line-height:1.6;color:${E.mute};">
              <a href="${PLAY_STORE_URL}" style="color:${E.mute};font-weight:700;text-decoration:underline;">Get the app on Google Play</a>
            </p>
            <p style="margin:6px 0 0;font-size:11px;line-height:1.6;color:${E.faint};">
              You're receiving this because you have an account with ${safeName}.
            </p>
          </td>
        </tr>

      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
}

/**
 * Bulletproof button. Outlook ignores padding on an anchor, so the shape comes
 * from a table cell and the anchor only carries the text — the difference
 * between a gold button and a bare blue link for every Windows Outlook user.
 * A full-width pill, as in the app; Outlook squares the corners, which is fine.
 */
function button(label: string, url: string): string {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0;">
      <tr>
        <td bgcolor="#F5A623" align="center" style="background-color:#F5A623;border-radius:999px;">
          <a href="${escapeHtml(url)}" style="display:block;padding:14px 22px;font-family:${FONT};font-size:15px;font-weight:800;color:${E.ink};text-decoration:none;border-radius:999px;">${escapeHtml(label)}</a>
        </td>
      </tr>
    </table>`;
}

/** A link shown as a link: readable size, no letter-spacing, an anchor with its own colour so the client does not paint it default blue. */
function linkBlock(url: string, display: string): string {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 0;">
      <tr>
        <td bgcolor="${E.ground}" align="center" style="background-color:${E.ground};border:1px solid #F5A623;border-radius:14px;padding:14px 12px;">
          <a href="${escapeHtml(url)}" style="font-family:${MONO_FONT};font-size:15px;font-weight:700;color:${E.amber};text-decoration:none;word-break:break-all;">${escapeHtml(display)}</a>
        </td>
      </tr>
    </table>`;
}

/** A big, monospaced, selectable code block — for 2FA and email verification. */
function codeBlock(code: string): string {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0;">
      <tr>
        <td bgcolor="${E.ground}" align="center" style="background-color:${E.ground};border:1px solid #F5A623;border-radius:14px;padding:18px 12px;">
          <span style="font-family:${MONO_FONT};font-size:30px;font-weight:700;letter-spacing:0.30em;color:${E.ink};">${escapeHtml(code)}</span>
        </td>
      </tr>
    </table>`;
}

// Only needed for templates interpolating untrusted, unauthenticated
// input (the /trainers demo form) — someone submitting that form could
// otherwise inject arbitrary markup/links into the notification email
// that lands in a real inbox.
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function welcomeEmailHtml(name: string, brand: EmailBrand, appUrl: string, stores: { androidAppUrl?: string; iosAppUrl?: string } = {}): string {
  // Sent from inside signUp(), before onboarding (program selection, goals,
  // etc.) has actually run — it used to say "pick a training program",
  // which read as if nothing had been set up yet even for someone who'd
  // already chosen or been assigned one during onboarding. Kept generic
  // instead of assuming any particular setup state.
  // name traces back to displayName, a free-text field the user sets
  // themselves at signup — unescaped, a display name like <img
  // src=x onerror=...> would render raw here (self-XSS, since this only
  // ever mails the account owner's own inbox, but cheap to close).
  name = escapeHtml(name);
  const { name: appName } = brandOf(brand);
  return shell(brand, `
    <div style="font-size:11px;font-weight:700;letter-spacing:0.2em;color:${E.amber};text-transform:uppercase;">Welcome</div>
    <h1 style="margin:8px 0 10px;font-size:26px;line-height:1.15;font-weight:900;color:${E.ink};">You're in, ${name}.</h1>
    <p style="margin:0;font-size:14px;line-height:1.6;color:#5E5148;">
      Your account is live. Log your first workout, track a meal, and start your streak.
    </p>
    ${button('Open ' + appName, appUrl)}
    ${storeLinks(stores)}
  `, 'Your account is live — here is where to start.');
}

/** "Get the app" row for the store listings the admin has entered; nothing while both are empty. */
function storeLinks(stores: { androidAppUrl?: string; iosAppUrl?: string }): string {
  // Two equal text pills, not store badges: a badge image is blocked until
  // the reader allows images, and the Play badge used to appear twice.
  const pill = (label: string, url: string) => `<td bgcolor="${E.ground}" style="background-color:${E.ground};border:1px solid ${E.line};border-radius:10px;"><a href="${escapeHtml(url)}" style="display:inline-block;padding:9px 14px;font-family:${FONT};font-size:12px;font-weight:700;color:${E.ink};text-decoration:none;">${label}</a></td>`;
  const pills = [
    ...(stores.iosAppUrl ? [pill('App Store', stores.iosAppUrl)] : []),
    pill('Google Play', androidStoreUrl(stores.androidAppUrl)),
  ];
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0;"><tr><td style="border-top:1px solid ${E.line};font-size:0;line-height:0;height:1px;">&nbsp;</td></tr></table>
    <p style="margin:16px 0 0;font-size:13px;line-height:1.55;color:${E.body};">
      <strong style="color:${E.ink};">Get the app.</strong> Full screen, reminders that reach you, and your watch's steps and sleep on your dashboard. Log in with this same email.
    </p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:12px 0 0;"><tr>${pills.join('<td width="8" style="font-size:0;line-height:0;">&nbsp;</td>')}</tr></table>`;
}

// Firebase Auth can send its own verification and password-reset mail, but it
// sends it from noreply@<project>.firebaseapp.com — a domain with no SPF or
// DKIM alignment to this app's own sending domain, and no reputation tied to
// it. Spam filters treat that exactly as you'd expect. These two templates let
// the same mail go out through Resend from the configured RESEND_FROM_EMAIL
// instead, using an action link minted server-side by the Admin SDK, so the
// address a member sees is the app's own.
export function verifyEmailHtml(name: string, link: string, brand: EmailBrand): string {
  name = escapeHtml(name);
  const { name: appName } = brandOf(brand);
  return shell(brand, `
    <h1 style="margin:0 0 12px;font-size:22px;font-weight:900;color:#2B1B12;">Confirm your email, ${name}.</h1>
    <p style="margin:0;font-size:14px;line-height:1.6;color:#5E5148;">
      One tap and your account is ready. This link expires in an hour.
    </p>
    ${button('Confirm Email', link)}
    <p style="margin:20px 0 0;font-size:12px;line-height:1.6;color:#8A7B6F;">
      If the button doesn't work, paste this into your browser:<br>
      <span style="color:#8A7B6F;word-break:break-all;">${escapeHtml(link)}</span>
    </p>
    <p style="margin:16px 0 0;font-size:12px;color:#8A7B6F;">
      Didn't sign up? Ignore this email and nothing happens.
    </p>
  `, "One tap and your account is ready.");
}

// The code-based counterpart to verifyEmailHtml. A link drags the member out
// of the PWA into their default browser — a different session, which is where
// every confusing thing about link verification comes from. A code never
// leaves the app.
export function verifyCodeEmailHtml(code: string, brand: EmailBrand): string {
  const { name: appName } = brandOf(brand);
  return shell(brand, `
    <h1 style="margin:0 0 12px;font-size:22px;font-weight:900;color:#2B1B12;">Your confirmation code</h1>
    <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#5E5148;">
      Enter this in ${appName} to confirm your email. It expires in 15 minutes.
    </p>
    ${codeBlock(code)}
    <p style="margin:20px 0 0;font-size:12px;color:#8A7B6F;">
      Didn't sign up? Ignore this email and nothing happens.
    </p>
  `, "Your code expires in 15 minutes.");
}

export function passwordResetEmailHtml(link: string, brand: EmailBrand): string {
  const { name: appName } = brandOf(brand);
  return shell(brand, `
    <h1 style="margin:0 0 12px;font-size:22px;font-weight:900;color:#2B1B12;">Reset your password</h1>
    <p style="margin:0;font-size:14px;line-height:1.6;color:#5E5148;">
      Tap below to choose a new password. This link expires in an hour.
    </p>
    ${button('Reset Password', link)}
    <p style="margin:20px 0 0;font-size:12px;line-height:1.6;color:#8A7B6F;">
      If the button doesn't work, paste this into your browser:<br>
      <span style="color:#8A7B6F;word-break:break-all;">${escapeHtml(link)}</span>
    </p>
    <p style="margin:16px 0 0;font-size:12px;color:#8A7B6F;">
      Didn't ask for this? Ignore this email — your password stays as it is.
    </p>
  `, "Choose a new password — link expires in an hour.");
}

// Sent to a landing-page visitor who left their email via the exit-intent
// popup before finishing the quiz/signup — the popup promises "we'll send
// you a link to jump back in", so this is what actually fulfills that
// promise. Links straight to /onboarding rather than any saved progress,
// since the quiz itself is anonymous (see ONBOARDING_DRAFT_KEY in
// onboarding/page.tsx) and only resumable on the same browser/device via
// its own localStorage draft — there's no server-side draft tied to this
// email to deep-link into.
export function landingLeadFollowupEmailHtml(brand: EmailBrand, appUrl: string): string {
  const { name: appName } = brandOf(brand);
  return shell(brand, `
    <h1 style="margin:0 0 12px;font-size:22px;font-weight:900;color:#2B1B12;">Ready when you are.</h1>
    <p style="margin:0;font-size:14px;line-height:1.6;color:#5E5148;">
      You started building your program on ${appName} — here's your link to pick up right where you left off.
    </p>
    ${button('Continue My Program', `${appUrl}/onboarding`)}
  `);
}

export function trainerLeadEmailHtml(lead: {
  name: string; email: string; businessName?: string; phone?: string; clientCount?: string; message?: string;
  // This one goes to STAFF, not a member, and its call site has no config
  // read to take a brand from — so it keeps the hardcoded name it always had.
}, appUrl: string, brand: EmailBrand = 'Warfare Fitness'): string {
  const rows = [
    ['Name', lead.name],
    ['Email', lead.email],
    ['Business', lead.businessName],
    ['Phone', lead.phone],
    ['Client count', lead.clientCount],
    ['Message', lead.message],
  ].filter(([, v]) => v) as [string, string][];
  const rowsHtml = rows.map(([k, v]) => `<p style="margin:0 0 8px;font-size:14px;color:#5E5148;"><strong style="color:#2B1B12;">${escapeHtml(k)}:</strong> ${escapeHtml(v)}</p>`).join('');
  return shell(brand, `
    <h1 style="margin:0 0 16px;font-size:20px;font-weight:900;color:#2B1B12;">New Demo Request 🎯</h1>
    ${rowsHtml}
    ${button('View in Admin Panel', `${appUrl}/admin`)}
  `);
}

export function achievementEmailHtml(name: string, titles: string[], brand: EmailBrand, appUrl: string): string {
  name = escapeHtml(name);
  const list = titles.map((t) => `<li style="margin:4px 0;">🏆 ${escapeHtml(t)}</li>`).join('');
  const { name: appName } = brandOf(brand);
  return shell(brand, `
    <h1 style="margin:0 0 12px;font-size:22px;font-weight:900;color:#2B1B12;">New achievement${titles.length > 1 ? 's' : ''}, ${name}!</h1>
    <ul style="margin:0;padding-left:18px;font-size:14px;line-height:1.7;color:#5E5148;">${list}</ul>
    ${button('View Achievements', `${appUrl}/achievements`)}
  `);
}

export function coachingApplicationEmailHtml(
  name: string, status: 'approved' | 'rejected', planName: string, reason: string | undefined, brand: EmailBrand, appUrl: string,
): string {
  name = escapeHtml(name);
  planName = escapeHtml(planName);
  reason = reason ? escapeHtml(reason) : reason;
  if (status === 'approved') {
    const { name: appName } = brandOf(brand);
  return shell(brand, `
      <h1 style="margin:0 0 12px;font-size:22px;font-weight:900;color:#2B1B12;">You're approved for 1:1 Coaching!</h1>
      <p style="margin:0;font-size:14px;line-height:1.6;color:#5E5148;">
        Great news, ${name} — your application for &quot;${planName}&quot; has been approved. Complete your payment to get started.
      </p>
      ${button('Complete Payment', `${appUrl}/profile`)}
    `);
  }
  const { name: appName } = brandOf(brand);
  return shell(brand, `
    <h1 style="margin:0 0 12px;font-size:22px;font-weight:900;color:#2B1B12;">1:1 Coaching Application Update</h1>
    <p style="margin:0;font-size:14px;line-height:1.6;color:#5E5148;">
      Thanks for applying, ${name}. We're not able to take you on for 1:1 coaching right now${reason ? `: ${reason}` : '.'}
      Keep crushing your training — you're welcome to re-apply later.
    </p>
  `);
}

export function trialEndingEmailHtml(name: string, daysLeft: number, brand: EmailBrand, appUrl: string): string {
  name = escapeHtml(name);
  const { name: appName } = brandOf(brand);
  return shell(brand, `
    <h1 style="margin:0 0 12px;font-size:22px;font-weight:900;color:#2B1B12;">Your trial ends in ${daysLeft} day${daysLeft === 1 ? '' : 's'}</h1>
    <p style="margin:0;font-size:14px;line-height:1.6;color:#5E5148;">
      Hey ${name}, just a heads up — your free trial wraps up soon. Keep your progress, streak, and programs going without interruption.
    </p>
    ${button('Manage Membership', `${appUrl}/profile`)}
  `);
}

/**
 * The notice before a PAID trial converts — sent from the Stripe webhook on
 * customer.subscription.trial_will_end, three days out.
 *
 * Written to be the email a dispute form would otherwise be filled in from:
 * the plan, the exact amount, the exact date, what the charge will look like
 * on a statement, and how to stop it. Nothing is asked of a member who wants
 * to continue. trialEndingEmailHtml above is the FREE-trial version the cron
 * sends and says "free"; this one never does, because this trial was paid for.
 */
export function trialChargeReminderEmailHtml(opts: {
  name: string;
  planName: string;
  chargeDate: string;
  amountLabel: string | null;
  cadence: string | null;
  statementDescriptor: string;
  brand: EmailBrand;
  appUrl: string;
}): string {
  const name = escapeHtml(opts.name);
  const plan = escapeHtml(opts.planName);
  const date = escapeHtml(opts.chargeDate);
  const descriptor = escapeHtml(opts.statementDescriptor);
  const { name: appName } = brandOf(opts.brand);
  const money = opts.amountLabel
    ? `<strong style="color:#2B1B12;">${escapeHtml(opts.amountLabel)}${opts.cadence ? ' ' + escapeHtml(opts.cadence) : ''}</strong>`
    : 'the plan price';
  const row = (k: string, v: string) => `
        <tr>
          <td style="padding:10px 14px;font-size:13px;color:#8A7B6F;border-top:1px solid #E9DFD0;white-space:nowrap;">${k}</td>
          <td align="right" style="padding:10px 14px;font-size:13px;font-weight:700;color:#2B1B12;border-top:1px solid #E9DFD0;">${v}</td>
        </tr>`;
  return shell(opts.brand, `
    <h1 style="margin:0 0 12px;font-size:22px;font-weight:900;color:#2B1B12;">Your trial ends on ${date}</h1>
    <p style="margin:0;font-size:14px;line-height:1.6;color:#5E5148;">
      Hey ${name}. Your ${plan} trial ends on ${date}. From then, ${escapeHtml(appName)} bills ${money}
      to the card you used at checkout. It will show on your statement as <strong style="color:#2B1B12;">${descriptor}</strong>.
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0;border:1px solid #E9DFD0;border-radius:12px;border-collapse:separate;overflow:hidden;">
      <tr>
        <td style="padding:10px 14px;font-size:13px;color:#8A7B6F;white-space:nowrap;">Plan</td>
        <td align="right" style="padding:10px 14px;font-size:13px;font-weight:700;color:#2B1B12;">${plan}</td>
      </tr>${row('First charge', date)}${row('Amount', opts.amountLabel ? escapeHtml(opts.amountLabel) + (opts.cadence ? ' ' + escapeHtml(opts.cadence) : '') : 'Plan price')}
    </table>
    <p style="margin:22px 0 0;font-size:14px;line-height:1.6;color:#5E5148;">
      <strong style="color:#2B1B12;">Nothing to do if you want to keep going.</strong>
      Want to stop before then? Cancel from Manage membership any time before ${date} and you will not be charged.
    </p>
    ${button('Manage membership', `${opts.appUrl}/profile`)}
  `, `${opts.amountLabel ? opts.amountLabel + (opts.cadence ? ' ' + opts.cadence : '') + ' from ' : 'Billing starts '}${opts.chargeDate}. Cancel any time before then.`);
}

/**
 * Abandoned checkout, sent once by the hourly job a few hours after someone
 * opened checkout for a plan and did not finish (see lib/checkoutRecovery).
 *
 * No discount and no urgency theatre: the plan, what it costs, the trial if
 * there is one, and a button straight back into checkout for that plan. The
 * closing line says this is the only one they will get, and means it.
 */
export function checkoutRecoveryEmailHtml(opts: {
  name: string;
  planName: string;
  amountLabel: string;
  trialLabel: string | null;
  resumeUrl: string;
  brand: EmailBrand;
  /** 'first' a few hours after they left; 'followup' two days on. */
  step?: 'first' | 'followup';
}): string {
  const name = escapeHtml(opts.name);
  const plan = escapeHtml(opts.planName);
  const { name: appName } = brandOf(opts.brand);
  const followup = opts.step === 'followup';
  const offer = opts.trialLabel
    ? `<strong style="color:#2B1B12;">${escapeHtml(opts.trialLabel)}</strong>, then ${escapeHtml(opts.amountLabel)}. Cancel any time.`
    : `<strong style="color:#2B1B12;">${escapeHtml(opts.amountLabel)}</strong>. Cancel any time.`;
  const heading = followup ? 'Still thinking about it?' : 'You were one step away';
  const intro = followup
    ? `Hey ${name}. Two days ago you got as far as the payment step for <strong style="color:#2B1B12;">${plan}</strong> on ${escapeHtml(appName)}.
      If you had finished, you&rsquo;d be on day two of your program by now. It only takes a minute, and the first week costs less than a coffee.`
    : `Hey ${name}. You started signing up for <strong style="color:#2B1B12;">${plan}</strong> on ${escapeHtml(appName)} and didn&rsquo;t finish.
      Your program, your standards tests and your progress are all set up and waiting on the other side of it.`;
  const closing = followup
    ? 'This is the last note about it. If now isn&rsquo;t the time, no hard feelings, and your account will be here when it is.'
    : 'We&rsquo;ll send one more note in a couple of days, then leave you alone.';
  return shell(opts.brand, `
    <h1 style="margin:0 0 12px;font-size:22px;font-weight:900;color:#2B1B12;">${heading}</h1>
    <p style="margin:0;font-size:14px;line-height:1.6;color:#5E5148;">${intro}</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0;border:1px solid #E9DFD0;border-radius:12px;border-collapse:separate;overflow:hidden;">
      <tr>
        <td style="padding:10px 14px;font-size:13px;color:#8A7B6F;white-space:nowrap;">Plan</td>
        <td align="right" style="padding:10px 14px;font-size:13px;font-weight:700;color:#2B1B12;">${plan}</td>
      </tr>
      <tr>
        <td style="padding:10px 14px;font-size:13px;color:#8A7B6F;border-top:1px solid #E9DFD0;white-space:nowrap;">Price</td>
        <td align="right" style="padding:10px 14px;font-size:13px;color:#2B1B12;border-top:1px solid #E9DFD0;">${offer}</td>
      </tr>
    </table>
    ${button('Finish signing up', opts.resumeUrl)}
    <p style="margin:22px 0 0;font-size:12px;line-height:1.6;color:#8A7B6F;">
      If something went wrong at the payment step, just reply to this email and a human will sort it out.
      ${closing}
    </p>
  `, `${plan}: ${opts.trialLabel ? opts.trialLabel + ', then ' : ''}${opts.amountLabel}. Pick up where you left off.`);
}

export function twoFactorCodeEmailHtml(code: string, brand: EmailBrand): string {
  const { name: appName } = brandOf(brand);
  return shell(brand, `
    <h1 style="margin:0 0 12px;font-size:20px;font-weight:900;color:#2B1B12;">Your sign-in code</h1>
    <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#5E5148;">
      Enter this code to finish signing in. It expires in 10 minutes.
    </p>
    ${codeBlock(code)}
    <p style="margin:20px 0 0;font-size:12px;line-height:1.6;color:#8A7B6F;">
      Didn't try to sign in? You can safely ignore this email — your password wasn't shared.
    </p>
  `, 'Your sign-in code expires in 10 minutes.');
}

// Sent to the account's on-file login email whenever 2FA is turned off or
// its notification address is changed — a hijacked session can make these
// changes without a password, so the real owner needs an out-of-band way
// to notice even if they never touch Settings themselves. Deliberately NOT
// sent to the new twoFactorEmail (that could BE the attacker's address).
export function twoFactorSettingsChangedEmailHtml(
  name: string, change: string, brand: EmailBrand, appUrl: string,
): string {
  name = escapeHtml(name);
  change = escapeHtml(change);
  const { name: appName } = brandOf(brand);
  return shell(brand, `
    <h1 style="margin:0 0 12px;font-size:20px;font-weight:900;color:#2B1B12;">Security setting changed</h1>
    <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#5E5148;">
      Hey ${name}, this is a heads up that ${change} on your account.
    </p>
    <p style="margin:0;font-size:14px;line-height:1.6;color:#5E5148;">
      If this was you, no action needed. If you didn't make this change, secure your account immediately by resetting your password.
    </p>
    ${button('Review Settings', `${appUrl}/settings`)}
  `);
}

export function paymentFailedEmailHtml(name: string, brand: EmailBrand, appUrl: string): string {
  name = escapeHtml(name);
  const { name: appName } = brandOf(brand);
  return shell(brand, `
    <h1 style="margin:0 0 12px;font-size:22px;font-weight:900;color:#2B1B12;">Your last payment didn't go through</h1>
    <p style="margin:0;font-size:14px;line-height:1.6;color:#5E5148;">
      Hey ${name}, we couldn't process your most recent membership payment. Update your billing details to keep your access uninterrupted.
    </p>
    ${button('Update Billing', `${appUrl}/profile`)}
  `);
}

/**
 * The result of a public standards test, emailed to whoever asked for it.
 *
 * Written to be worth opening on its own. The subject line is the verdict
 * rather than an announcement, the table comes before any pitch because the
 * table is what they asked for, and the advice under it is real — giving away
 * how to close the gap is what makes the offer at the bottom credible rather
 * than the usual withheld-answer routine.
 *
 * No greeting paragraph, no exclamation marks, no encouragement. The brand is
 * "civilian life, military standard", and this reads accordingly.
 */
export function standardsResultEmailHtml(opts: {
  standardTitle: string;
  results: { label: string; yours: string; target: string; passed: boolean }[];
  /** The single event that let them down, if there is one obvious one. */
  weakest?: { label: string; yours: string; target: string } | null;
  passedAll: boolean;
  brand: EmailBrand;
  appUrl: string;
  /** Present only when they ticked the optional marketing box. */
  unsubscribeUrl?: string;
}): string {
  const { standardTitle, results, weakest, passedAll, brand, appUrl, unsubscribeUrl } = opts;

  const rows = results.map((r) => `
    <tr>
      <td style="padding:10px 0;border-bottom:1px solid #E9DFD0;font-size:14px;color:#2B1B12;">${escapeHtml(r.label)}</td>
      <td align="right" style="padding:10px 0;border-bottom:1px solid #E9DFD0;font-size:14px;font-weight:700;color:${r.passed ? '#2E8B57' : '#C0392B'};">
        ${escapeHtml(r.yours)}
      </td>
      <td align="right" style="padding:10px 0 10px 14px;border-bottom:1px solid #E9DFD0;font-size:14px;color:#8A7B6F;">
        needs ${escapeHtml(r.target)}
      </td>
    </tr>`).join('');

  // Specific, and specific to the event that actually failed. Generic advice
  // here would undo the credibility the numbers above just bought.
  const ADVICE: Record<string, string> = {
    'Pull-ups': 'Greasing the groove beats training to failure. Several sub-maximal sets spread through the day, most days, adds reps faster than three hard sets twice a week. Weighted negatives fill in the top end.',
    'Push-ups': 'This is a two-minute event, so it is as much a pacing problem as a strength one. Practise it as sets on a clock rather than one long grind, and the total climbs.',
    'Sit-ups': 'Almost always a pacing and hip-flexor endurance issue rather than an abdominal strength one. Time your sets and stop one rep short of ragged.',
    'Plank': 'Add time in small, boring increments. Fifteen seconds a week on a held position is a lot over two months.',
    'Bleep test level': 'Aerobic base, and nothing else. Slow, conversational running, more of it than feels useful, with one hard interval session a week.',
  };
  const runAdvice = 'Most people who lift are limited here, not in the gym. Build an easy aerobic base first, then add one interval session a week. Trying to fix a run time with hard efforts alone stalls in about three weeks.';
  const advice = weakest ? (ADVICE[weakest.label] ?? runAdvice) : '';

  const headline = passedAll
    ? `You meet the ${escapeHtml(standardTitle)} standard.`
    : weakest
      ? `${escapeHtml(weakest.yours)} against ${escapeHtml(weakest.target)} on ${escapeHtml(weakest.label.toLowerCase())}.`
      : 'Here is where you stand.';

  const preheader = passedAll
    ? `You cleared every event of the ${standardTitle}.`
    : weakest
      ? `${weakest.label}: ${weakest.yours} against a standard of ${weakest.target}.`
      : 'Your result against the published standard.';

  return shell(brand, `
    <h1 style="margin:0 0 6px;font-size:22px;font-weight:900;color:#2B1B12;line-height:1.25;">${headline}</h1>
    <p style="margin:0 0 18px;font-size:13px;color:#8A7B6F;">Measured against ${escapeHtml(standardTitle)}.</p>

    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;">
      ${rows}
    </table>

    ${advice ? `
      <p style="margin:22px 0 6px;font-size:13px;font-weight:800;color:#2B1B12;text-transform:uppercase;letter-spacing:0.06em;">
        What closes it
      </p>
      <p style="margin:0;font-size:14px;line-height:1.6;color:#5E5148;">${escapeHtml(advice)}</p>
    ` : `
      <p style="margin:22px 0 0;font-size:14px;line-height:1.6;color:#5E5148;">
        Clearing every event puts you past the fitness filter. Holding it while everything else is
        going wrong is the actual test, and that is a training problem rather than a fitness one.
      </p>
    `}

    <p style="margin:22px 0 0;font-size:14px;line-height:1.6;color:#5E5148;">
      Our 90-day programs are built around these standards, session by session, and adjust from what
      you actually lifted last time. Start a trial if you want to see one.
    </p>

    ${button(passedAll ? 'See the programs' : 'Close the gap', `${appUrl}/onboarding`)}

    <p style="margin:26px 0 0;font-size:11px;line-height:1.5;color:#8A7B6F;">
      This test covers what can be measured in a gym. Real selection also involves swimming in boots,
      obstacle and endurance courses, loaded marches and navigation. Passing here means you would not
      be sent home on the fitness test. It does not mean you would pass the course.
    </p>
    <p style="margin:10px 0 0;font-size:11px;line-height:1.5;color:#8A7B6F;">
      Not affiliated with any armed force. Standards reproduced from published sources.
    </p>
    ${unsubscribeUrl ? `
      <p style="margin:14px 0 0;font-size:11px;color:#8A7B6F;">
        <a href="${escapeHtml(unsubscribeUrl)}" style="color:#8A7B6F;">Stop these emails</a>
      </p>
    ` : ''}
  `, preheader);
}

/**
 * The one template every funnel email uses: a heading, a few short
 * paragraphs, one button, and an unsubscribe line that is always there.
 * Plain on purpose — these go to people who did not convert, and hype is
 * what they already walked away from.
 */
export function marketingEmailHtml(opts: {
  brand: EmailBrand;
  appUrl: string;
  heading: string;
  paragraphs: string[];
  cta: { label: string; path: string };
  unsubscribeUrl: string;
  name?: string;
}): string {
  const { brand, appUrl, heading, paragraphs, cta, unsubscribeUrl, name } = opts;
  const body = `
    <h1 style="margin:0 0 14px;font-size:22px;line-height:1.25;color:#2B1B12;">${escapeHtml(heading)}</h1>
    ${name ? `<p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#5E5148;">${escapeHtml(name)},</p>` : ''}
    ${paragraphs.map((p) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#5E5148;">${escapeHtml(p)}</p>`).join('')}
    ${button(cta.label, `${appUrl.replace(/\/$/, '')}${cta.path}`)}
    <p style="margin:28px 0 0;font-size:12px;line-height:1.5;color:#8A7B6F;">
      You are getting this because you asked for it. Changed your mind?
      <a href="${escapeHtml(unsubscribeUrl)}" style="color:#8A7B6F;">Unsubscribe in one click</a>.
    </p>`;
  return shell(brand, body, heading);
}

/** A message from the admin to one member. No unsubscribe line: it is a letter, not a campaign. */
/**
 * The daily error digest, sent to admins only. Same layout as every other
 * email; the three columns are the message, how often, and where it was last
 * seen. Errors arrive from the browser, so every cell is escaped.
 */
export function errorDigestEmailHtml(opts: {
  brand: EmailBrand; appUrl: string; totalHits: number;
  errors: { message: string; count: number; lastUrl?: string | null }[];
}): string {
  const { brand, appUrl, errors, totalHits } = opts, n = errors.length;
  const cell = `padding:10px 0;border-bottom:1px solid ${E.line};vertical-align:top;`;
  const rows = errors.map((e) => `
      <tr>
        <td style="${cell}font-size:13px;line-height:1.45;color:${E.ink};">${escapeHtml(e.message).slice(0, 200)}
          <div style="margin-top:3px;font-size:11px;color:${E.mute};word-break:break-all;">${escapeHtml(e.lastUrl ?? '—')}</div></td>
        <td align="right" style="${cell}padding-left:12px;font-size:13px;font-weight:800;color:${E.amber};white-space:nowrap;">${e.count}×</td>
      </tr>`).join('');
  return shell(brand, `
    <div style="font-size:11px;font-weight:700;letter-spacing:0.2em;color:${E.amber};text-transform:uppercase;">Error digest</div>
    <h1 style="margin:8px 0 6px;font-size:22px;line-height:1.2;font-weight:900;color:${E.ink};">${n} unresolved error${n === 1 ? '' : 's'} in the last 24h</h1>
    <p style="margin:0 0 14px;font-size:13px;line-height:1.5;color:${E.mute};">${totalHits} total occurrence${totalHits === 1 ? '' : 's'}. Most frequent first.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${E.line};">${rows}</table>
    ${button('Open the Errors list', appUrl.replace(/\/+$/, '') + '/admin')}
  `, `${n} unresolved error${n === 1 ? '' : 's'}, ${totalHits} occurrence${totalHits === 1 ? '' : 's'}.`);
}

export function directEmailHtml(opts: { brand: EmailBrand; paragraphs: string[]; name?: string }): string {
  const { brand, paragraphs, name } = opts;
  const body = `
    ${name ? `<p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#5E5148;">${escapeHtml(name)},</p>` : ''}
    ${paragraphs.map((p) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#5E5148;">${escapeHtml(p)}</p>`).join('')}`;
  return shell(brand, body, paragraphs[0] ?? '');
}

/**
 * One day of the free plan: the session, as the program has it, with the
 * pitch for the rest kept to a line and a button. The last day says what
 * they have done and what changes after it.
 */
/**
 * One line per day on what the app does with this session that an email
 * cannot. The free week is an assessment, not a trial: every email shows
 * the session AND the thing the reader is doing by hand that the product
 * does for them. By the last day the email is visibly the poor cousin of
 * the app, which is the point. Cycled for 14- and 30-day plans.
 */
const DRIP_APP_LINES: { title: string; text: string }[] = [
  { title: 'What you are doing by hand today', text: 'Writing down sets and reps. In the app this session is a checklist: tap a set, it is saved, and the weight for next week is already decided from what you lifted today.' },
  { title: 'The app counts this', text: 'A rest day is a completed day. The app keeps the streak through it and puts tomorrow on the calendar, so the week does not quietly fall apart on the day you did nothing.' },
  { title: 'Your numbers against the standard', text: 'Run time, push-ups, pull-ups: the app keeps a PT test log and shows each one against the published standard, so you know the exact gap you are training to close, not a feeling.' },
  { title: 'The half you are not seeing', text: 'Training is half of it. The app scans a barcode or a plate photo and logs it, sets a target that matches this program, and tells you when you are under it.' },
  { title: 'Next week is not this week again', text: 'This email can only repeat week one. The app builds week two from what you actually logged: heavier where you were strong, held where you were not. That is the difference between a plan and a program.' },
  { title: 'Nobody is watching this inbox', text: 'In the app your week is visible: sessions done, sessions missed, the streak. Members in the community post theirs. It is harder to skip a day when it shows.' },
];

export function dripEmailHtml(opts: {
  brand: EmailBrand;
  appUrl: string;
  program: { id: string; name: string; weeks: number; daysPerWeek: number; ongoing?: boolean };
  dayNumber: number;
  totalDays: number;
  session: { label: string; isRest: boolean; exercises: { name: string; sets: number; reps: number | string; restSeconds?: number; notes?: string }[] };
  unsubscribeUrl: string;
  /** The live trial terms (lib/publicBranding getPublicTrialTerms). Absent: no price is named at all. */
  offer?: { ctaLabel: string; disclosure: string };
}): string {
  const { brand, appUrl, program, dayNumber, totalDays, session, unsubscribeUrl } = opts;
  const offer = opts.offer ?? { ctaLabel: 'Get Started', disclosure: 'Cancel anytime.' };
  const base = appUrl.replace(/\/$/, '');
  const isLast = dayNumber >= totalDays;
  const weeksDone = Math.max(1, Math.round(totalDays / 7));
  const joinUrl = `${base}/onboarding?programId=${encodeURIComponent(program.id)}`;
  const rows = session.isRest ? '' : session.exercises.map((e) => `
    <tr>
      <td style="padding:10px 0;border-bottom:1px solid #E9DFD0;font-size:14px;color:#2B1B12;">
        <strong>${escapeHtml(e.name)}</strong>${e.notes ? `<br><span style="font-size:12px;color:#8A7B6F;">${escapeHtml(e.notes)}</span>` : ''}
      </td>
      <td align="right" style="padding:10px 0;border-bottom:1px solid #E9DFD0;font-size:14px;color:#2B1B12;white-space:nowrap;">
        ${e.sets} × ${escapeHtml(String(e.reps))}${e.restSeconds ? `<br><span style="font-size:12px;color:#8A7B6F;">rest ${e.restSeconds}s</span>` : ''}
      </td>
    </tr>`).join('');

  // Rest days get the "app counts this" line; training days rotate the rest.
  const trainingLines = DRIP_APP_LINES.filter((_, i) => i !== 1);
  const appLine = session.isRest ? DRIP_APP_LINES[1] : trainingLines[(dayNumber - 1) % trainingLines.length];
  const appBlock = `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0;">
      <tr><td style="padding:14px 16px;background:#FFF9EE;border-left:3px solid #F5A623;">
        <p style="margin:0 0 4px;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#8A7B6F;">${escapeHtml(appLine.title)}</p>
        <p style="margin:0;font-size:14px;line-height:1.5;color:#5E5148;">${escapeHtml(appLine.text)}</p>
      </td></tr>
    </table>`;

  const intro = dayNumber === 1
    ? `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#5E5148;">This is the real week one of ${escapeHtml(program.name)}, not a sample. Do it as written and write your numbers down. On day ${totalDays} you will know where you stand.</p>`
    : '';

  const body = `
    <p style="margin:0 0 6px;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#8A7B6F;">Assessment · day ${dayNumber} of ${totalDays} · ${escapeHtml(program.name)}</p>
    <h1 style="margin:0 0 14px;font-size:22px;line-height:1.25;color:#2B1B12;">${escapeHtml(session.isRest ? 'Rest day. It still counts.' : session.label || 'Training day')}</h1>
    ${intro}
    ${session.isRest
      ? `<p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#5E5148;">Nothing to lift today, on purpose. The program schedules rest because that is when yesterday's work becomes strength. Walk, eat, sleep. Tomorrow is already on its way.</p>`
      : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 4px;">${rows}</table>
         <p style="margin:12px 0 0;font-size:13px;line-height:1.5;color:#8A7B6F;">Warm up for five minutes first. Rest as written. If a weight is not given, pick one that makes the last two reps hard and clean. Write down what you did.</p>`}
    ${appBlock}
    ${isLast
      ? `<h2 style="margin:26px 0 8px;font-size:18px;line-height:1.3;color:#2B1B12;">Where you stand</h2>
         <p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#5E5148;">You have finished ${weeksDone === 1 ? 'week one' : `${weeksDone} weeks`} of ${program.ongoing === true ? 'an ongoing program' : `a ${program.weeks}-week program`}, on paper, with no one tracking it. That is the hardest way to do it, and you did it. Everything from here changes: the loads move with your numbers, ${program.ongoing === true ? '' : 'the phases change every four weeks, '}the PT log shows the gap closing. Your place in the program starts exactly where this week left off. ${escapeHtml(offer.disclosure)}</p>
         ${button(escapeHtml(offer.ctaLabel), joinUrl)}
         <p style="margin:14px 0 0;font-size:13px;line-height:1.5;color:#8A7B6F;">Not for you? That is fine. This was the last email unless you asked for the tips.</p>`
      : `<p style="margin:20px 0 0;font-size:13px;line-height:1.5;color:#8A7B6F;">Day ${dayNumber + 1} lands tomorrow morning. Want the app doing this instead of your notebook? ${escapeHtml(offer.disclosure)}</p>
         ${button(escapeHtml(offer.ctaLabel), joinUrl)}`}
    <p style="margin:28px 0 0;font-size:12px;line-height:1.5;color:#8A7B6F;">
      You asked for ${totalDays} days of ${escapeHtml(program.name)}. Changed your mind?
      <a href="${escapeHtml(unsubscribeUrl)}" style="color:#8A7B6F;">Stop them in one click</a>.
    </p>`;
  return shell(brand, body, `Assessment day ${dayNumber} of ${totalDays}`);
}

// ── Partner program ─────────────────────────────────────────────────────────

export function partnerApplicationReceivedEmailHtml(name: string, brand: EmailBrand, appUrl: string): string {
  name = escapeHtml(name);
  return shell(brand, `
    <h1 style="margin:0 0 12px;font-size:22px;font-weight:900;color:#2B1B12;">Application received</h1>
    <p style="margin:0;font-size:14px;line-height:1.6;color:#5E5148;">
      Thanks, ${name}. We review partner applications by hand, usually within two working days. You will get an email either way.
    </p>
    ${button('Check status', `${appUrl}/partner`)}
  `, 'We got your partner application');
}

export function partnerDecisionEmailHtml(
  name: string, status: 'active' | 'rejected' | 'suspended', opts: { code: string; percent: number; reason?: string }, brand: EmailBrand, appUrl: string,
): string {
  name = escapeHtml(name);
  const reason = opts.reason ? escapeHtml(opts.reason) : '';
  if (status === 'active') {
    return shell(brand, `
      <h1 style="margin:0 0 12px;font-size:22px;font-weight:900;color:#2B1B12;">You're in — welcome, partner</h1>
      <p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#5E5148;">
        ${name}, your application is approved. Your link is live and you earn <strong>${opts.percent}%</strong> of every payment from members who join through it, for as long as they stay.
      </p>
      ${linkBlock(`${appUrl}/p/${opts.code}`, `${appUrl.replace(/^https?:\/\//, '')}/p/${opts.code}`)}
      <p style="margin:12px 0 0;font-size:14px;line-height:1.6;color:#5E5148;">Your dashboard has the link, a QR code, ready-made posts and the videos.</p>
      ${button('Open partner dashboard', `${appUrl}/partner`)}
    `, 'Your partner link is live');
  }
  if (status === 'suspended') {
    return shell(brand, `
      <h1 style="margin:0 0 12px;font-size:22px;font-weight:900;color:#2B1B12;">Partner account paused</h1>
      <p style="margin:0;font-size:14px;line-height:1.6;color:#5E5148;">
        ${name}, your partner link has been paused${reason ? `: ${reason}` : '.'} Approved commissions are still paid out. Reply to this email if you think this is a mistake.
      </p>
    `);
  }
  return shell(brand, `
    <h1 style="margin:0 0 12px;font-size:22px;font-weight:900;color:#2B1B12;">Partner application update</h1>
    <p style="margin:0;font-size:14px;line-height:1.6;color:#5E5148;">
      Thanks for applying, ${name}. We are not able to take you on as a partner right now${reason ? `: ${reason}` : '.'} You are welcome to apply again later.
    </p>
  `);
}

export function adminPartnerApplicationEmailHtml(
  profile: { name: string; email: string; channels: string; audience: string; about: string; website?: string }, code: string, brand: EmailBrand, appUrl: string,
): string {
  const row = (k: string, v: string) => `<tr><td style="padding:4px 8px 4px 0;font-size:13px;color:#8A7B6F;vertical-align:top;white-space:nowrap;">${k}</td><td style="padding:4px 0;font-size:13px;color:#5E5148;">${escapeHtml(v)}</td></tr>`;
  return shell(brand, `
    <h1 style="margin:0 0 12px;font-size:20px;font-weight:900;color:#2B1B12;">New partner application</h1>
    <table style="border-collapse:collapse;">
      ${row('Name', profile.name)}${row('Email', profile.email)}${row('Code', code)}${row('Channels', profile.channels)}${row('Audience', profile.audience)}${row('Website', profile.website ?? '—')}${row('About', profile.about)}
    </table>
    ${button('Review in admin', `${appUrl}/admin/partners`)}
  `, `Partner application from ${profile.name}`);
}

export function partnerPayoutEmailHtml(name: string, amountLabel: string, method: 'connect' | 'manual', brand: EmailBrand, appUrl: string): string {
  name = escapeHtml(name);
  return shell(brand, `
    <h1 style="margin:0 0 12px;font-size:22px;font-weight:900;color:#2B1B12;">Payout sent: ${escapeHtml(amountLabel)}</h1>
    <p style="margin:0;font-size:14px;line-height:1.6;color:#5E5148;">
      ${name}, your commission payout of <strong>${escapeHtml(amountLabel)}</strong> is on its way${method === 'connect' ? ' to your connected Stripe account. It usually lands within 2 business days.' : '. We are sending it by bank transfer to the details you gave us.'}
    </p>
    ${button('View statement', `${appUrl}/partner?tab=payouts`)}
  `, `Payout sent: ${amountLabel}`);
}
