import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// Middleware runs on Edge - we check installer status via a lightweight approach
// The actual installer check happens client-side due to Firebase SDK limitations in Edge

// A security scan flagged the CSP's script-src as weakened by unsafe-inline/
// unsafe-eval — both let injected code run, defeating most of what CSP is
// for. Fixed here (not in next.config.js's static headers, which can't
// vary per request) with a per-request nonce: every inline/first-party
// script gets a fresh, unguessable token that only this response's CSP
// authorizes, so an attacker-injected <script> tag has no way to know the
// right nonce and gets blocked outright — the actual attack unsafe-inline
// left open. 'strict-dynamic' extends that trust to scripts a nonce'd
// script loads dynamically (e.g. the digimetrix.ai widget's own loader),
// so the explicit host allowlist below is a fallback for older browsers
// that don't support strict-dynamic, not the primary trust mechanism.
export function middleware(request: NextRequest) {
  // Page code for routes with an id in the path lives under folders like
  // "[id]", requested as "%5Bid%5D". Some networks re-spell that path
  // ("%5bid%5d", "%28app%29", a second layer of escaping), and the static
  // file server only knows one spelling, so the screen fails to load. Every
  // spelling is answered with the same file: each segment is decoded and
  // written back the one way the file server expects.
  {
    const raw = new URL(request.url).pathname;
    if (raw.startsWith('/_next/static/')) {
      const fixed = raw.split('/').map((seg) => {
        let d = seg;
        for (let i = 0; i < 3; i++) { try { const n = decodeURIComponent(d); if (n === d) break; d = n; } catch { break; } }
        return encodeURIComponent(d);
      }).join('/');
      if (fixed === raw) return NextResponse.next();
      const to = new URL(request.url); to.pathname = fixed;
      return NextResponse.rewrite(to);
    }
  }
  const { pathname } = request.nextUrl;

  // Rewrite (not redirect — invisible to the browser, still shows
  // /favicon.ico in its address bar/tab-icon request) real /favicon.ico
  // traffic to a genuine dynamic Route Handler. Next's static favicon.ico
  // file convention can't reflect the admin's configured
  // favicon/logo — confirmed live (see api/dynamic-favicon/route.ts's own
  // comment for the full story) — but this rewrite happens here, at the
  // Edge, rather than reading Firestore directly here: this app's Firebase
  // setup doesn't work in the Edge runtime middleware executes under (see
  // the comment two lines below), so the actual config read happens in
  // that Node-runtime route instead — this middleware only maps the URL.
  if (pathname === '/favicon.ico') {
    return NextResponse.rewrite(new URL('/api/dynamic-favicon', request.url));
  }

  // btoa (not Buffer, which isn't guaranteed in the Edge runtime middleware
  // executes under) — randomUUID()'s output is plain ASCII, so this is a
  // safe base64 encode with no Unicode edge cases to worry about.
  const nonce = btoa(crypto.randomUUID());
  // The native iOS/Android apps (Capacitor, see capacitor.config.ts) load this
  // site in their web view and inject the native bridge as an inline script,
  // which a nonce-only script-src blocks — leaving the app unable to tell it
  // is an app (no HealthKit / Health Connect, the PWA install banner shows).
  // Those web views send the "WarfareFitnessNative" UA marker; for them the
  // nonce is replaced by unsafe-inline. The web view is a controlled context
  // (the app's own binary chooses what it loads), so this does not reopen
  // the browser-side inline-script hole the nonce was added to close.
  const nativeApp = (request.headers.get('user-agent') || '').includes('WarfareFitnessNative');
  // The native apps sell nothing (store billing rules, see
  // src/lib/native/billing.ts): the marketing landing page with its offer
  // and the checkout page are never shown inside them.
  if (nativeApp) {
    if (pathname === '/') return NextResponse.redirect(new URL('/dashboard?source=native', request.url));
    if (pathname === '/checkout' || pathname.startsWith('/checkout/')) return NextResponse.redirect(new URL('/membership', request.url));
    // The trainer white-label offer is priced and sold on the website only.
    if (pathname === '/trainers' || pathname.startsWith('/trainers/')) return NextResponse.redirect(new URL('/membership', request.url));
  }
  const scriptSelf = nativeApp ? "'self' 'unsafe-inline'" : `'self' 'nonce-${nonce}' 'strict-dynamic'`;
  const csp = [
    "default-src 'self'",
    // www.googletagmanager.com serves GA4's own gtag.js loader (loaded by
    // a nonce'd <Script> in ConsentGatedScripts). strict-dynamic already
    // trusts it as a script loaded BY a nonce'd script in any browser that
    // supports strict-dynamic — this explicit host is the fallback for
    // browsers/webviews that don't, same reasoning as digimetrix.ai above.
    // js.stripe.com / checkout.stripe.com: Stripe.js for the on-site
    // checkout (/checkout). Loaded by a nonce'd bundle, so strict-dynamic
    // already trusts it; the explicit hosts are the fallback for browsers
    // and webviews without strict-dynamic, same as the two above.
    // 'wasm-unsafe-eval' lets the barcode scanner's WebAssembly engine compile.
    // It permits WebAssembly only; eval() and inline script stay blocked.
    `script-src ${scriptSelf} 'wasm-unsafe-eval' https://www.googletagmanager.com https://connect.facebook.net https://js.stripe.com https://checkout.stripe.com`,
    // A prior attempt scoped unsafe-inline to style-src-attr only, on the
    // assumption this app never injects raw <style> blocks — that was
    // wrong. Framer Motion (AnimatePresence/layout animations) and the
    // digimetrix.ai chat widget both inject actual <style> elements at
    // runtime, which style-src-elem governs, not style-src-attr — the
    // scoped version blocked those outright (observed live: "Applying
    // inline style violates... style-src-elem", widget/animations broken
    // in production). unsafe-inline has to cover both style-src-elem and
    // style-src-attr for this app to render correctly; style-src is kept
    // as the combined fallback for browsers that don't support the elem/
    // attr split at all.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "style-src-elem 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "style-src-attr 'unsafe-inline'",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "media-src 'self' https: blob:",
    // fonts.gstatic.com is also needed here, not just in font-src — the PWA
    // service worker's CacheFirst strategy for the "others" catch-all
    // fetches font files via the Fetch API to populate its cache, and
    // fetch() calls are governed by connect-src regardless of what the
    // resource actually is. font-src alone only covers the browser's own
    // native @font-face loading, not a script-initiated fetch of the same
    // URL — missing this here blocked every woff2 the service worker tried
    // to cache, reported live as repeated CSP violations + "no-response"
    // Workbox errors.
    // www.facebook.com/tr is the Meta Pixel's own tracking beacon endpoint;
    // *.google-analytics.com and *.analytics.google.com are GA4's — both
    // pixels are loaded (consent-gated) by ConsentGatedScripts and fire
    // real network requests to these on every trackEvent() call, which
    // connect-src (not script-src) governs regardless of where the script
    // that initiated them was loaded from.
    // apis.google.com is Firebase Auth's own lazily-loaded iframe manager
    // (js/api.js). It's allowed as a SCRIPT via strict-dynamic, but the PWA
    // service worker intercepts the request and re-issues it as a fetch()
    // (see next.config.js's NetworkOnly rule for this exact hostname) — and
    // fetch is governed by connect-src, not script-src, regardless of what
    // the resource actually is. Without it here the request was blocked
    // outright, surfacing as a CSP violation plus a "Response with null
    // body status cannot have body" throw from the SW's own error handler.
    // www.googletagmanager.com is the SAME situation as apis.google.com
    // above — GA4's own loader script (gtag/js?id=...) is allowed as a
    // SCRIPT via strict-dynamic, but the service worker's runtime-caching
    // strategy re-issues that same request as a fetch() to populate its
    // cache, which only connect-src governs. Missing it here blocked the
    // request outright the moment GA was actually turned on (reported live:
    // "violates... connect-src", "no-response" from NetworkFirst.js).
    // www.google.com is Firestore's own reachability probe. The WebChannel
    // transport fetches https://www.google.com/images/cleardot.gif to decide
    // whether the network is up before and during a stream. Blocked, the
    // transport reports itself errored and Firestore tears the stream down
    // and reconnects — which is latency on EVERY Firestore connection, on
    // every page, and it looked like a slow app rather than a CSP problem.
    // Same class as fonts.gstatic.com, apis.google.com and googletagmanager
    // above: a hostname the app never references itself, reached only by a
    // library or the service worker, and governed by connect-src.
    // Stripe, for /checkout. js.stripe.com is here as well as in script-src
    // for the same reason as apis.google.com and googletagmanager above:
    // the service worker's cross-origin catch-all intercepts the script
    // load and re-issues it as a fetch(), which only connect-src governs —
    // missing, Stripe.js never loaded and the checkout panel was blank.
    // api/checkout/hooks/m/r/q.stripe.* are what Stripe.js then talks to
    // from OUR page (session setup, 3DS, fraud signals, telemetry).
    // Requests made inside Stripe's iframe are governed by Stripe's own
    // policy, not this one.
    "connect-src 'self' https://*.googleapis.com https://apis.google.com https://www.google.com https://*.firebaseapp.com https://*.r2.dev https://*.r2.cloudflarestorage.com https://*.sentry.io https://*.ingest.sentry.io https://*.supabase.co https://fonts.gstatic.com https://www.facebook.com https://connect.facebook.net https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://js.stripe.com https://api.stripe.com https://checkout.stripe.com https://hooks.stripe.com https://m.stripe.network https://m.stripe.com https://r.stripe.com https://q.stripe.com https://www.youtube.com https://www.youtube-nocookie.com https://i.ytimg.com",
    // Firebase Auth opens a hidden same-project iframe at
    // <project>.firebaseapp.com/__/auth/iframe as part of its normal init
    // (session persistence / cross-tab auth-state sync) — this fires even
    // for plain email/password sign-in, not just OAuth popups. It's
    // Firebase's own domain for this project, so allowing it here is safe;
    // 'none' was blocking it outright (seen live as a framing CSP violation
    // on every page load).
    // youtube.com/youtube-nocookie.com — the onboarding welcome-video modal
    // embeds an admin-configured YouTube URL (system/config.videoGreetingUrl)
    // as an iframe; without this it's silently blocked by the CSP with no
    // visible error beyond the console, reported live as "the welcome video
    // doesn't show" right after finishing onboarding.
    // checkout.stripe.com / js.stripe.com / hooks.stripe.com — Stripe's
    // Embedded Checkout iframe on /checkout, plus the 3-D Secure challenge
    // frame it opens. Without these the whole checkout is a blank box.
    "frame-src https://*.firebaseapp.com https://www.youtube.com https://www.youtube-nocookie.com https://checkout.stripe.com https://js.stripe.com https://hooks.stripe.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

  // Allow public assets, API routes, and install page
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname.startsWith('/icons') ||
    pathname === '/manifest.json' ||
    pathname === '/sw.js' ||
    // Real workbox chunk filenames are content-hashed (e.g.
    // /workbox-4754cf3d.js) — an exact-string match against the bare
    // '/workbox-' prefix could never match any of them, so this branch
    // never actually fired for the workbox runtime itself. Harmless today
    // (the fallthrough path below sets an identical CSP value either way,
    // the only difference being an x-nonce request header nothing reads
    // for a static JS asset), but the comment's intent was clearly to
    // cover these files specifically.
    pathname.startsWith('/workbox-')
  ) {
    const response = NextResponse.next();
    response.headers.set('Content-Security-Policy', csp);
    return response;
  }

  // x-nonce is read by the root layout (via next/headers) to stamp the
  // same nonce onto the inline/third-party <Script> tags it renders —
  // without this round-trip there'd be no way for a Server Component to
  // know the nonce this middleware just generated for the current request.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);

  // Partner attribution from any page: /?pref=CODE drops the same httpOnly
  // cookie /p/CODE does. The code is not validated here (no Firestore at
  // the edge) — /api/partner/attach checks it against partnerCodes when the
  // visitor signs up, and the page reports the click to /api/partner/click.
  // 60 days matches the program default; the real window is re-checked
  // server-side against config at attach time.
  const pref = request.nextUrl.searchParams.get('pref');
  if (pref && /^[A-Za-z0-9]{3,20}$/.test(pref)) {
    response.cookies.set('wf_ref', pref.toUpperCase(), {
      httpOnly: true, sameSite: 'lax', secure: request.nextUrl.protocol === 'https:', path: '/', maxAge: 60 * 24 * 3600,
    });
  }
  return response;
}

export const config = {
  // favicon.ico deliberately NOT excluded here (unlike _next/static and
  // _next/image, which genuinely never need middleware) — it needs to
  // reach the rewrite logic above. This matcher used to skip middleware
  // for it entirely, silently making that rewrite dead code no request
  // could ever actually hit.
  // The second entry is only for the escape-spelling fix at the top of middleware().
  matcher: ['/((?!_next/static|_next/image).*)', '/_next/static/chunks/app/:path*'],
};
