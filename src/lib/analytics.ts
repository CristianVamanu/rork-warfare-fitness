/**
 * Product + ad analytics — Google Analytics 4, with Meta Pixel for the five
 * ad-conversion events only.
 *
 * Both scripts only load when their env var is actually set (see
 * AnalyticsScripts in layout.tsx), so a dev/staging environment with no
 * pixel configured never fires real events at Meta/Google. trackEvent()
 * itself is always safe to call regardless — it no-ops if the underlying
 * script never loaded (e.g. an ad-blocker, or pixels not configured at
 * all), rather than throwing and breaking the calling code path (signup,
 * checkout) over an analytics failure.
 *
 * Until this taxonomy existed the whole product emitted four events (lead,
 * sign-up, begin checkout, purchase) — enough to measure ad spend, not
 * enough to answer whether anyone reaches a first workout or where
 * onboarding loses them. The product events below are GA4-only: Meta has no
 * use for them, and sending them there would only inflate the pixel's
 * event volume.
 */

import { funnelHit, type FunnelStep } from '@/lib/funnel';

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    gtag?: (...args: unknown[]) => void;
  }
}

// Meta and GA4 use different event vocabularies for the same real-world
// action — this map lets call sites use one name and fire both correctly,
// instead of every call site needing to know both platforms' conventions.
const META_EVENT: Record<string, string> = {
  Lead: 'Lead',
  CompleteRegistration: 'CompleteRegistration',
  StartTrial: 'StartTrial',
  Purchase: 'Purchase',
  InitiateCheckout: 'InitiateCheckout',
};
const GA_EVENT = {
  // Ad conversions (mirrored to Meta above)
  Lead: 'generate_lead',
  CompleteRegistration: 'sign_up',
  StartTrial: 'start_trial',
  Purchase: 'purchase',
  InitiateCheckout: 'begin_checkout',
  // Product funnel (GA4 only)
  OnboardingStep: 'onboarding_step',
  OnboardingComplete: 'onboarding_complete',
  ProgramAssigned: 'program_assigned',
  WorkoutStarted: 'workout_started',
  WorkoutCompleted: 'workout_completed',
  WorkoutAbandoned: 'workout_abandoned',
  WorkoutDraftRestored: 'workout_draft_restored',
  MealLogged: 'meal_logged',
  BarcodeScanned: 'barcode_scanned',
  PaywallViewed: 'paywall_viewed',
  OnboardingRevealViewed: 'onboarding_reveal_viewed',
  OnboardingStartPressed: 'onboarding_start_pressed',
  // Public program landing pages (GA4 only)
  ProgramCtaClick: 'program_cta_click',
  ProgramFaqOpen: 'program_faq_open',
} as const;

export type AnalyticsEvent = keyof typeof GA_EVENT;

/**
 * Runs `send` now if the script is there, otherwise waits for it.
 *
 * The pixel and GA4 mount after the page does, so an event fired on arrival
 * (back from checkout, opening checkout) ran before they existed and was
 * silently lost. Only waits when the visitor has accepted cookies; anyone
 * else never gets the scripts, and nothing is kept for them.
 */
function whenLoaded(which: 'fbq' | 'gtag', send: (fn: (...args: unknown[]) => void) => void, tries = 40) {
  const fn = window[which];
  if (fn) { try { send(fn); } catch { /* never break the page */ } return; }
  let accepted = false;
  try { accepted = localStorage.getItem('cookieConsent') === 'accepted'; } catch { /* blocked storage */ }
  if (accepted && tries > 0) setTimeout(() => whenLoaded(which, send, tries - 1), 250);
}

export function trackEvent(name: AnalyticsEvent, params?: Record<string, unknown>) {
  try {
    if (typeof window === 'undefined') return;
    // The site's own funnel counter: anonymous daily tallies, no cookie, so
    // it counts the visitors who reject cookies and the days before any
    // pixel is configured. See lib/funnel.
    const fs: FunnelStep | null = name === 'OnboardingStep' && typeof params?.step === 'number' ? `q${params.step}` as FunnelStep
      : name === 'OnboardingRevealViewed' ? 'reveal' : name === 'OnboardingStartPressed' ? 'start'
      : name === 'CompleteRegistration' ? 'account' : name === 'Purchase' || name === 'StartTrial' ? 'paid' : name === 'Lead' ? 'lead' : null;
    if (fs) {
      // A quiz resumed from a saved draft opens on the question the person
      // left, so reaching q11 in this session never passed q7 in it. Count
      // every earlier question too, so each stage is never larger than the
      // one before it. funnelHit dedupes, so nothing counts twice.
      if (name === 'OnboardingStep' && typeof params?.step === 'number') {
        for (let n = 1; n < params.step && n <= 13; n++) funnelHit(`q${n}` as FunnelStep);
        funnelHit('visit');
      }
      funnelHit(fs);
    }
    const meta = META_EVENT[name];
    if (meta) whenLoaded('fbq', (fbq) => fbq('track', meta, params));
    whenLoaded('gtag', (gtag) => gtag('event', GA_EVENT[name], params));
  } catch {
    // Never let a broken/blocked analytics script break the real user flow.
  }
}
