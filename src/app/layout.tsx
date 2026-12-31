import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { Suspense } from 'react';
import { PartnerRefCapture } from '@/components/partner/PartnerRefCapture';
import './globals.css';
import { AppLinkOpen } from '@/components/app/AppLinkOpen';
import { AuthProvider } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { themeBootstrapScript, splashBootstrapScript, publicThemeScript } from '@/lib/theme';
import { DEFAULT_THEME, normalizeTheme } from '@/lib/themes';
import { getLandingSettings } from '@/lib/serverConfig';
import { getSystemConfig } from '@/lib/firestore';
import { staleCache } from '@/lib/staleCache';
import { ServiceWorkerUpdater } from '@/components/ui/ServiceWorkerUpdater';
import { AppToaster } from '@/components/ui/AppToaster';
import { ChunkErrorReloader } from '@/components/ui/ChunkErrorReloader';
import { ErrorReporter } from '@/components/ui/ErrorReporter';
import { CookieConsent } from '@/components/ui/CookieConsent';
import { ConsentGatedScripts } from '@/components/ui/ConsentGatedScripts';
import { NativeStatusColour } from '@/components/ui/NativeStatusColour';

// generateMetadata runs on EVERY server render — and with the app layout
// force-dynamic, that is every navigation. It read system/config from
// Firestore each time (through the client SDK, on the server, which is also
// the source of the build-time "auth/invalid-api-key" noise). Branding
// changes when an admin edits it, not per request: cache it for a minute.
// A failed read is remembered too, briefly, and answered with the last good
// branding: see lib/staleCache for what an outage used to do to every page.

// The default theme set in Admin. Read for every page, so remembered for a while.
// The old copy is shown while a new one is read, so no visitor waits for the database.
const getDefaults = staleCache(getLandingSettings, { ttlMs: 30_000, errorTtlMs: 15_000, staleForMs: 12 * 60 * 60_000 });

// Branding comes from the same read, through the Admin SDK. It used the browser SDK, whose
// idle connection drops on a server: the next page then sat through its 3 second timeout.
const getBranding = async () => (await getDefaults())?.system ?? null;

export async function generateMetadata(): Promise<Metadata> {
  const cfg = await getBranding();
  const name = (cfg?.appName as string) || 'Warfare Fitness';
  const logoUrl = cfg?.logoUrl as string | undefined;
  const faviconUrl = cfg?.faviconUrl as string | undefined;
  const description = 'Workouts that adapt to you, nutrition tracking, AI food scan and challenges with friends. Home or gym. Free trial.';
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://warfarefitness.com';
  // Falls back to the app icon for social previews when no dedicated
  // share image has been set — better than no image at all, which is what
  // "no OG tags" previously meant (a bare, imageless link card everywhere
  // this URL got shared: iMessage, Slack, Twitter/X, Discord, etc).
  // logoUrl first (a banner-shaped logo suits a link card better than a
  // square app icon), then the uploaded favicon, and only then the bundled
  // file — which is the same two-color placeholder as the rest of
  // /icons/*, so it should be the last resort rather than the second.
  // The share picture for any link without its own (WhatsApp, iMessage, X…).
  const ogImage = `${appUrl}/og-share.jpg`;

  return {
    metadataBase: new URL(appUrl),
    title: name,
    description,
    // No explicit `manifest` field — Next's file convention auto-serves
    // src/app/manifest.ts at /manifest.webmanifest and links it for us.
    appleWebApp: {
      capable: true,
      statusBarStyle: 'black-translucent',
      title: name,
    },
    // Next renders `capable` as the standard mobile-web-app-capable tag
    // only. Safari on iPhone still reads the Apple-prefixed one to decide
    // whether a home-screen icon opens full screen or as a browser view
    // with an address bar and a close button. Emit both.
    other: { 'apple-mobile-web-app-capable': 'yes' },
    // A dedicated favicon (small, square — admin-uploaded separately from
    // the main logo, which is often a large banner-style image that turns
    // into an unrecognizable blob shrunk to 16x16px) is preferred for the
    // tab icon when set; falls back to the logo, then the bundled default.
    // This previously listed the custom URL AND /icons/icon-192x192.png as
    // two <link rel="icon"> entries, intended as a fallback pair. It is not
    // one. Multiple rel="icon" links are alternatives a browser picks
    // between BEFORE fetching — normally by their `sizes` attribute — and
    // neither entry declared `sizes` at all, so the choice was arbitrary
    // and browsers frequently picked the bundled file. That bundled file is
    // a placeholder containing exactly two colors (#F5A623 on #0A0A0A): the
    // yellow dot. Offering it as a peer of the real icon meant the tab
    // sometimes rendered the placeholder even when the upload was perfectly
    // reachable.
    //
    // One candidate only, marked `sizes: 'any'` so it wins at every size.
    // The real fallback is /favicon.ico, which src/middleware.ts rewrites to
    // /api/dynamic-favicon — that route serves the configured icon's bytes
    // and already falls back to the bundled file if the upload is
    // unreachable, which is a fallback that actually runs on failure.
    icons: faviconUrl || logoUrl
      ? { icon: [{ url: (faviconUrl || logoUrl)!, sizes: 'any' }], apple: (faviconUrl || logoUrl)! }
      : { icon: '/icons/icon-192x192.png', apple: '/icons/icon-192x192.png' },
    openGraph: {
      title: name,
      description,
      url: appUrl,
      siteName: name,
      images: [{ url: ogImage, width: 1200, height: 630 }],
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title: name,
      description,
      images: [ogImage],
    },
  };
}

// In the iPhone app the page must not zoom: iOS zooms the web view in when a
// text field is tapped (the sign-in email, for one) and leaves it zoomed, so
// every screen after that sits off to the side with fixed bars displaced.
// Everywhere else pinch-to-zoom stays on, up to 5x, for low-vision users.
export async function generateViewport(): Promise<Viewport> {
  const ua = (await headers()).get('user-agent') || '';
  const iosApp = ua.includes('WarfareFitnessNative') && /iPhone|iPad|iPod/.test(ua);
  return {
    width: 'device-width',
    initialScale: 1,
    ...(iosApp ? { maximumScale: 1, userScalable: false } : { maximumScale: 5 }),
    // The iPhone app paints its status bar strip in this colour (MainViewController.swift).
    themeColor: iosApp ? '#0A0A0A' : '#F5A623',
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Set by src/middleware.ts on every request — required to authorize the
  // inline/third-party <Script> tags below under the nonce-based CSP (a
  // static nonce baked into the HTML wouldn't protect against anything,
  // since an attacker could just read it out of the page source).
  // Next 15: request APIs (headers/cookies/params) are async.
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const publicTheme = normalizeTheme((await getDefaults())?.membership?.defaultTheme) ?? DEFAULT_THEME;
  return (
    <html lang="en" className="dark">
      <head>
        <meta name="mobile-web-app-capable" content="yes" />
        {/* Runs before first paint. If this device has a signed-in session
            (a flag AuthContext keeps in localStorage — Firebase's own session
            lives in IndexedDB, which nothing synchronous can read), mark
            <html> so CSS shows the brand splash instead of the landing page
            until the redirect to the dashboard lands. Strangers have no
            flag and see the fully server-rendered landing immediately,
            which is what search engines and paid traffic get too. The
            landing used to render a spinner for EVERYONE on the server to
            avoid a flash for the few; this gives both. Nonce'd for the CSP. */}
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: "try{if(localStorage.getItem('wf:session')==='1')document.documentElement.setAttribute('data-wf-session','1')}catch(e){}"
              // The intro, the quiz and the sign-in pages wear the default
              // theme set in Admin from the first paint (ThemeContext keeps it).
              + publicThemeScript(publicTheme)
              // The phone apps are marked with html.wf-native (for app-only tweaks).
              // The shell's UA marker is there before any script, so no flash.
              + "try{if(navigator.userAgent.indexOf('WarfareFitnessNative')>-1){document.documentElement.classList.add('wf-native');if(/iPhone|iPad|iPod/.test(navigator.userAgent)){document.documentElement.classList.add('wf-native-ios');var v=document.querySelector('meta[name=viewport]');if(v)v.setAttribute('content','width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no')}}}catch(e){}",
          }}
        />
        {/* Light mode, early, on app-shell paths only — so a signed-in
            member who prefers it does not watch the dashboard paint dark
            and flip. Public paths are never touched here, and the provider
            has the final say once it runs (lib/theme). Nonce'd for the CSP. */}
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: themeBootstrapScript() + splashBootstrapScript() }}
        />
        {/* Open the connection to Firebase Storage (exercise demo videos,
            uploaded images) as early as possible, so the TLS/DNS handshake
            is already done by the time a video element needs to fetch —
            shaves a real chunk off first-frame latency on top of fixing
            "moov atom at end of file" MP4s with ffmpeg -movflags +faststart. */}
        <link rel="preconnect" href="https://firebasestorage.googleapis.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://firebasestorage.googleapis.com" />
        {/* /checkout: the TLS handshakes to Stripe happen while the page is
            still rendering, instead of after the first script tag appears. */}
        <link rel="preconnect" href="https://js.stripe.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://checkout.stripe.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://api.stripe.com" />
      </head>
      <body>
        {/* ThemeProvider INSIDE AuthProvider. The other way round, its
            useAuth() only ever saw the context default (user: null), so the
            saved theme was never loaded on sign-in and the toggle never
            persisted — and it had no way to go dark on sign-out. */}
        <AuthProvider>
        <ThemeProvider publicTheme={publicTheme}>
          {children}
          <NativeStatusColour />
          {/* A link that opened the phone app goes to its own page (phone apps only). */}
          <AppLinkOpen />
          <ServiceWorkerUpdater />
          <ChunkErrorReloader />
          <ErrorReporter />
          <CookieConsent />
          <AppToaster />
          {/* Counts ?pref=CODE partner landings; renders nothing. */}
          <Suspense fallback={null}><PartnerRefCapture /></Suspense>
        </ThemeProvider>
        </AuthProvider>
        <ConsentGatedScripts nonce={nonce} />
      </body>
    </html>
  );
}
