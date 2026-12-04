/**
 * Billing inside the native iOS/Android apps.
 *
 * Google Play and the App Store require purchases of digital memberships
 * made inside an app to go through their own billing, and forbid steering
 * to an outside checkout from within the app. So the apps never open Stripe:
 * every purchase entry point goes to /membership, which sells Google Play
 * subscriptions through RevenueCat when configured (lib/native/purchases)
 * and is otherwise a neutral notice. The website is unchanged.
 *
 * Every purchase entry point calls `nativeBillingBlocked()` first and, when
 * true, sends the user to the notice instead of Stripe.
 */
import { isNativeApp, nativePlatform } from '@/lib/native/health';
import { inAppPurchasesEnabled } from '@/lib/native/purchases';

export const NATIVE_MEMBERSHIP_PATH = '/membership';

/**
 * The marker for an account being created right now inside the iPhone or
 * Android app with store billing: `{ signupPlatform: 'ios' | 'android' }`,
 * or `{}` anywhere else. Such an account gets the store's trial only
 * (lib/membership signedUpInStoreApp). Written by every path that creates
 * an account, so no way of signing up in the app skips it.
 */
export function storeSignupMarker(): { signupPlatform?: 'ios' | 'android' } {
  // iPhone only for now: Google Play refuses purchases from this Android build
  // ("not configured for billing"), so an Android account marked here could
  // neither buy nor have the free trial. Android signs up as it did before.
  return storeOnboardingEnabled() ? { signupPlatform: 'ios' } : {};
}

/**
 * Whether onboarding sells the plan through the store (and new accounts get the
 * store's trial only). iPhone only until Google Play billing works for the
 * Android build; Android onboarding behaves as it did before.
 */
export function storeOnboardingEnabled(): boolean {
  return nativePlatform() === 'ios' && nativeBillingBlocked() && inAppPurchasesEnabled();
}

export function nativeBillingBlocked(): boolean {
  if (typeof navigator === 'undefined') return false;
  return isNativeApp() || navigator.userAgent.includes('WarfareFitnessNative');
}

/** Replaces a checkout navigation inside the app. Returns true when it did. */
export function redirectToNativeMembershipNotice(): boolean {
  if (!nativeBillingBlocked()) return false;
  window.location.href = NATIVE_MEMBERSHIP_PATH;
  return true;
}

/** Inside the iPhone app (by its user-agent marker, so it is right from the first paint). */
export function iosApp(): boolean {
  if (typeof navigator === 'undefined') return false;
  return navigator.userAgent.includes('WarfareFitnessNative') && /iPhone|iPad|iPod/.test(navigator.userAgent);
}
