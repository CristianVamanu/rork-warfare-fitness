/**
 * Store listings.
 *
 * The Android app is live, so its listing is a constant: every "Get it on
 * Google Play" badge works without anyone pasting a URL into Admin. A URL
 * entered there (a campaign link, say) still wins. iOS has no listing yet and
 * stays admin-only — empty means hidden.
 */
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.warfarefitness.app';

/** Served from the site so emails can load it; PNG because mail clients drop SVG. */
export const PLAY_BADGE_PNG = 'https://warfarefitness.com/brand/google-play-badge.png';

/** Google's badge terms ask for this line wherever the badge appears. */
export const PLAY_TRADEMARK_LINE = 'Google Play and the Google Play logo are trademarks of Google LLC.';

/**
 * Is there a store app for the device in hand? An iPhone needs the iOS
 * listing, an Android phone the Play one; a computer counts if either exists
 * (it can only show the link). Decides which single "get the app" prompt the
 * web dashboard shows: the store card when true, the add-to-home-screen strip
 * when false. Never both.
 */
export function deviceHasStoreApp(userAgent: string, androidUrl: string, iosUrl: string): boolean {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return !!iosUrl;
  if (/Android/i.test(userAgent)) return !!androidUrl;
  return !!(androidUrl || iosUrl);
}

export function androidStoreUrl(configured?: unknown): string {
  return (typeof configured === 'string' && configured.trim()) || PLAY_STORE_URL;
}
