import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Which accounts the app holds to the store's trial and sells to during
 * onboarding, per platform. The native layers are mocked: this runs the real
 * decision code with each platform's answers.
 */
const env = { platform: 'web' as 'ios' | 'android' | 'web', native: false, iap: true };
vi.mock('@/lib/native/health', () => ({ isNativeApp: () => env.native, nativePlatform: () => env.platform }));
vi.mock('@/lib/native/purchases', () => ({ inAppPurchasesEnabled: () => env.iap }));

const load = () => import('./billing');
const set = (platform: typeof env.platform, iap = true) => { env.platform = platform; env.native = platform !== 'web'; env.iap = iap; };

describe('store onboarding by platform', () => {
  beforeEach(() => { vi.stubGlobal('navigator', { userAgent: 'test' }); });

  it('iPhone: sells in onboarding and marks the account', async () => {
    set('ios');
    const b = await load();
    expect(b.storeOnboardingEnabled()).toBe(true);
    expect(b.storeSignupMarker()).toEqual({ signupPlatform: 'ios' });
  });
  it('Android: same flow as iPhone, sold through Google Play', async () => {
    set('android');
    const b = await load();
    expect(b.storeOnboardingEnabled()).toBe(true);
    expect(b.storeSignupMarker()).toEqual({ signupPlatform: 'android' });
    expect(b.nativeBillingBlocked()).toBe(true); // no Stripe inside the app, as before
  });
  it('website: unchanged', async () => {
    set('web');
    const b = await load();
    expect(b.storeOnboardingEnabled()).toBe(false);
    expect(b.storeSignupMarker()).toEqual({});
    expect(b.nativeBillingBlocked()).toBe(false);
  });
  it('an app build without store billing never marks an account', async () => {
    set('ios', false);
    const b = await load();
    expect(b.storeOnboardingEnabled()).toBe(false);
    expect(b.storeSignupMarker()).toEqual({});
  });
});
