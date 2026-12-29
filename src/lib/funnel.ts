/**
 * The site's own conversion funnel: anonymous daily tallies of how many
 * visitors reach each stage, from the landing page to a paid trial.
 *
 * Why it exists next to GA4 and the Meta Pixel: those only see visitors who
 * accepted cookies and only once their ids are configured, so "where does
 * the quiz lose people" had no answer for anyone who tapped Reject. This
 * counts a stage once per browser session and sends nothing that
 * identifies a person: no cookie, no id, no IP kept. The session-scoped
 * marker exists purely so a refresh does not count twice.
 */

export const FUNNEL_STEPS = [
  'visit', 'lead', 'q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9', 'q10', 'q11', 'q12', 'q13',
  'reveal', 'start', 'account', 'paid',
  // The public Ripz page: opened it, ripped a pack, shared a pull, tapped through to signup, used up the free packs.
  'ripz', 'ripz_rip', 'ripz_share', 'ripz_join', 'ripz_cap',
  // The phone call page (/call): opened it, answered the first question, got a program, tapped through.
  'call', 'call_answer', 'call_match', 'call_start',
] as const;
export type FunnelStep = typeof FUNNEL_STEPS[number];

export function isFunnelStep(v: unknown): v is FunnelStep {
  return typeof v === 'string' && (FUNNEL_STEPS as readonly string[]).includes(v);
}

/** utm_campaign, lower-cased and trimmed to a safe token, or 'direct'. */
export function normalizeCampaign(v: unknown): string {
  const s = typeof v === 'string' ? v.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40) : '';
  return s || 'direct';
}

const SENT_KEY = 'wf.funnel.sent';
/** Set on the owner's own devices from Admin → Funnel so test runs never
 *  count. localStorage, not session, so it survives closing the browser. */
export const IGNORE_KEY = 'wf.funnel.ignore';
export function isFunnelIgnored(): boolean {
  try { return localStorage.getItem(IGNORE_KEY) === '1'; } catch { return false; }
}
export function setFunnelIgnored(on: boolean) {
  try { if (on) localStorage.setItem(IGNORE_KEY, '1'); else localStorage.removeItem(IGNORE_KEY); } catch { /* private mode */ }
}
const CAMPAIGN_KEY = 'wf.funnel.campaign';

/** The campaign this session arrived under: remembered from the first URL
 *  that carried utm_campaign, so a later step on a clean URL still counts
 *  toward the ad that brought the visitor. */
export function sessionCampaign(): string {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('utm_campaign');
    if (fromUrl) { const c = normalizeCampaign(fromUrl); sessionStorage.setItem(CAMPAIGN_KEY, c); return c; }
    return sessionStorage.getItem(CAMPAIGN_KEY) || 'direct';
  } catch { return 'direct'; }
}

/** Ad landing pages (/start, /see) count under their own name so each can be
 *  compared with the home page: "<variant>-<utm_campaign or direct>". Stored
 *  for the session, so the quiz steps that follow count toward the same page. */
export function landingCampaign(variant: string): string {
  let utm = '';
  try { utm = new URLSearchParams(window.location.search).get('utm_campaign') || ''; } catch { /* ignore */ }
  const c = normalizeCampaign(`${variant}-${utm || 'direct'}`);
  try { sessionStorage.setItem(CAMPAIGN_KEY, c); } catch { /* private mode */ }
  return c;
}

export function funnelHit(step: FunnelStep, campaign?: string) {
  try {
    if (typeof window === 'undefined') return;
    if (isFunnelIgnored()) return;
    let sent: string[] = [];
    try { sent = JSON.parse(sessionStorage.getItem(SENT_KEY) || '[]'); } catch { sent = []; }
    if (sent.includes(step)) return;
    try { sessionStorage.setItem(SENT_KEY, JSON.stringify([...sent, step])); } catch { /* private mode: may double count, never blocks */ }
    const body = JSON.stringify({ step, campaign: campaign || sessionCampaign() });
    // sendBeacon survives the page unloading right after (a tap on Start
    // navigates away immediately); fetch with keepalive is the fallback.
    if (navigator.sendBeacon && navigator.sendBeacon('/api/funnel', new Blob([body], { type: 'application/json' }))) return;
    fetch('/api/funnel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
  } catch { /* analytics must never break the page */ }
}
