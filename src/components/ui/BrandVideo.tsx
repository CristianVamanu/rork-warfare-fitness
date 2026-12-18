'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * The burning-logo clip, fetched only when it is actually on screen.
 *
 * The file is 918KB. It was being rendered by three separate components with
 * `src` and `preload="auto"` set in the markup, which meant:
 *
 *  - The landing page downloaded it TWICE, once for the hero and once for
 *    the gated BrandSplash — and the splash is `display: none` for anyone
 *    without a session, so that copy was 918KB fetched to be shown to
 *    nobody. Measured on a throttled phone profile: 1.8MB of media on a
 *    page whose entire job is to load fast.
 *  - It competed with first paint, because a `<video preload="auto">` in
 *    the initial markup starts immediately, ahead of anything deferred.
 *
 * So the element ships with NO src at all. An IntersectionObserver attaches
 * one the first time the element is genuinely visible, which is never for a
 * hidden splash, and the poster — 72KB, already needed — holds the frame
 * until then. Loading is also deferred past the window load event so the
 * clip can never delay the content around it.
 *
 * Decorative in every position it is used, so failing to load is not a
 * failure state: the poster simply stays.
 */
export function BrandVideo({
  className,
  ariaHidden = true,
  still = false,
  small = false,
  eager = false,
  inline = false,
}: {
  className?: string;
  ariaHidden?: boolean;
  /** Show the still logo only and never download the clip (the apps' loading screen). */
  still?: boolean;
  /** Shown at about 180px or less (loading screen, sign-in): a 400px file
   *  under half the size of the full one, so it starts sooner. */
  small?: boolean;
  /** Start loading at once instead of waiting for the page to settle. For
   *  the loading screen, which is gone by the time the page has settled. */
  eager?: boolean;
  /** The loading screen: the clip is written into the page's HTML as a short, light loop (about 130 KB), so the
   *  browser starts it while the page is still loading instead of waiting for the app's code to run. */
  inline?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  // Safari can blank the poster once a src is attached (and never paints it
  // at all in some modes), leaving an empty box. The still logo is therefore
  // a real <img> underneath, and the video only fades in once it is playing.
  const [live, setLive] = useState(false);
  const inlineBox = useRef<HTMLSpanElement>(null);

  // The loading-screen clip is plain HTML so it can start before the app's
  // code runs. When the phone refuses to autoplay it (iPhone Low Power Mode
  // does), the browser paints its own play button over the logo. So the clip
  // stays invisible until it is really playing; until then the still logo
  // underneath is what shows, which is the same picture.
  useEffect(() => {
    if (!inline) return;
    const v = inlineBox.current?.querySelector('video');
    if (!v) return;
    const show = () => { v.style.opacity = '1'; };
    if (v.paused || v.readyState < 2) v.style.opacity = '0';
    v.addEventListener('playing', show);
    v.play().catch(() => {});
    return () => v.removeEventListener('playing', show);
  }, [inline]);

  useEffect(() => {
    const v = ref.current;
    if (!v || still || inline) return;

    let attached = false;
    const attach = () => {
      if (attached || !v.isConnected) return;
      attached = true;
      // iOS Safari autoplays only when it is certain the clip is muted and
      // inline. React sets `muted` as a property but not the attribute, so
      // set all of them explicitly before the src goes on.
      v.muted = true;
      v.defaultMuted = true;
      v.setAttribute('muted', '');
      v.setAttribute('playsinline', '');
      v.setAttribute('webkit-playsinline', '');
      v.autoplay = true;
      v.preload = 'auto';
      v.src = small ? '/videos/hero-logo-loop.mp4' : '/videos/hero-logo.mp4';
      v.load();
      // Safari can reject a play() issued before any data arrives; try again
      // once it can play, and on the first touch if autoplay was refused.
      v.addEventListener('canplay', () => { v.play().catch(() => {}); }, { once: true });
      const kick = () => { v.play().catch(() => {}); };
      window.addEventListener('touchstart', kick, { once: true, passive: true });
      // play() rejects when autoplay is refused; the poster stays, which is
      // the same thing the user would have seen anyway.
      v.play().catch(() => {});
    };

    // Past first paint. requestIdleCallback where it exists (not Safari),
    // a short timeout otherwise — either way the clip stops competing with
    // the text and images around it.
    const defer = () => {
      const ric = (window as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
      if (ric) ric(attach, { timeout: 2000 });
      else setTimeout(attach, 400);
    };

    if (eager) { attach(); return; }

    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      if (document.readyState === 'complete') defer();
      else window.addEventListener('load', defer, { once: true });
    }, { rootMargin: '200px' });
    io.observe(v);

    return () => io.disconnect();
  }, [still, small, eager, inline]);

  return (
    // iPhone web views ignore overflow-hidden + border-radius on a <video>
    // and paint it square, which showed as a dark square box behind the
    // rounded logo. A mask and its own compositing layer make WebKit clip it.
    <span
      className={`${className ?? ''} relative block overflow-hidden`}
      style={{ WebkitMaskImage: '-webkit-radial-gradient(white, black)', isolation: 'isolate', transform: 'translateZ(0)' }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={small ? '/videos/hero-logo-poster-sm.webp' : '/videos/hero-logo-poster.jpg'}
        alt={ariaHidden ? '' : 'Warfare Fitness'}
        aria-hidden={ariaHidden || undefined}
        className="absolute inset-0 w-full h-full object-cover"
      />
      {inline ? (
        // Raw HTML on purpose: React leaves the `muted` attribute out of server-rendered markup, and without it
        // phones refuse to autoplay. Written this way the clip plays before any JavaScript has loaded.
        <span
          ref={inlineBox}
          className="absolute inset-0 block"
          dangerouslySetInnerHTML={{ __html: '<video class="wf-quiet-video" src="/videos/hero-logo-loop.mp4" autoplay muted loop playsinline webkit-playsinline disableremoteplayback preload="auto" aria-hidden="true" tabindex="-1" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:inherit;pointer-events:none;transition:opacity .3s"></video>' }}
        />
      ) : (
      <video
          ref={ref}
          className={`wf-quiet-video absolute inset-0 w-full h-full object-cover rounded-[inherit] transition-opacity duration-500 ${live ? 'opacity-100' : 'opacity-0'}`}
          muted
          loop
          playsInline
          preload="none"
          onPlaying={() => setLive(true)}
          aria-hidden
          tabIndex={-1}
          style={{ pointerEvents: 'none' }}
        />
      )}
    </span>
  );
}
