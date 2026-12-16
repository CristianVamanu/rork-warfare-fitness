'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { BrandVideo } from './BrandVideo';

/**
 * Full-screen brand hold — the same burning-logo clip the landing page and
 * login screen open with.
 *
 * Used wherever the app has to block on a check that is usually fast but
 * occasionally isn't. A bare "Checking installation…" line spent that moment
 * telling the user about the app's internals; this spends it on the brand
 * instead, and the poster frame paints immediately so there is no flash of
 * empty background before the video is ready.
 *
 * Deliberately no spinner: the clip is short and looping, which reads as
 * "working" on its own. `label` is still rendered for screen readers.
 *
 * `gated`: render hidden, and let CSS reveal it. The landing page keeps this
 * in the HTML permanently and shows it only when <html> carries
 * data-wf-session — set by a pre-paint script for devices with a session —
 * so a returning member sees the logo instead of a flash of the marketing
 * page, while strangers and crawlers get the fully server-rendered landing
 * from the first byte. Visibility decided by CSS, not state, means the
 * server HTML and first client render are identical. See globals.css.
 *
 * The progress line under the logo is driven by real milestones, not a
 * timer that pretends. It is server-rendered at a small starting width so
 * something is on screen before any JavaScript runs; it jumps when the app
 * has hydrated (this component mounted), again when auth has answered, and
 * again when the redirect has been issued. Between milestones it creeps
 * toward — never reaching — the next mark, so it never looks frozen and
 * never claims a completion that has not happened. It only ever reaches the
 * end by the page going away.
 */

// Where the bar sits before hydration (also the SSR width), and the ceiling
// it creeps toward after each real event. None of them is 100: the page
// leaving is the only "done".
const START = 12;
const AFTER_HYDRATE = 45;
const AFTER_AUTH = 80;
const AFTER_REDIRECT = 93;

// The bar's position outlives any one splash. Opening the app mounts this
// screen more than once in a row (the page shell, then the app shell), and
// each new one used to start again from the beginning: the bar jumped back,
// which is the flicker. A splash that mounts within a few seconds of the
// last one carries on from where that one stopped.
const shared = { p: START, at: 0 };
const CARRY_MS = 4000;

export function BrandSplash({ label = 'Loading', gated = false }: { label?: string; gated?: boolean }) {
  const { loading, user } = useAuth();
  const fill = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  // Read inside the frame loop, so a change of milestone never restarts it.
  const ceiling = useRef(AFTER_HYDRATE);
  ceiling.current = !loading && user ? AFTER_REDIRECT : !loading ? AFTER_AUTH : AFTER_HYDRATE;

  // The phone's status bar takes the screen's colour. Read after mount so the server HTML stays the same for everyone.
  const [statusColour, setStatusColour] = useState('#FFF9EE');
  useEffect(() => { const c = getComputedStyle(document.documentElement).getPropertyValue('--wf-splash-bg').trim(); if (c) setStatusColour(c); }, []);

  useEffect(() => {
    // A gated splash that CSS is hiding (a stranger on the landing) has
    // nothing to report and should not tick in the background.
    if (gated && document.documentElement.getAttribute('data-wf-session') !== '1') return;

    let p = Date.now() - shared.at < CARRY_MS ? shared.p : START;
    let last = performance.now();
    let raf = 0;
    let shownWhole = -1;
    const paint = () => {
      // Scaled, not resized: the browser moves it without laying the page
      // out again, so it glides on a busy phone instead of stepping.
      if (fill.current) fill.current.style.transform = `scaleX(${p / 100})`;
      const whole = Math.round(p);
      if (whole !== shownWhole) { shownWhole = whole; track.current?.setAttribute('aria-valuenow', String(whole)); }
    };
    paint();
    const tick = (now: number) => {
      const dt = Math.min(100, now - last); last = now;
      // Every frame closes a fixed share of the gap to the current mark:
      // quick at first, slower as it nears, never reaching and never going
      // back. A new milestone only raises the mark it is heading for.
      const gap = ceiling.current - p;
      if (gap > 0.02) p += gap * (1 - Math.exp(-dt / 1600));
      shared.p = p; shared.at = Date.now();
      paint();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [gated]);

  return (
    <div
      {...(gated ? { 'data-brand-splash': '' } : {})}
      data-status-colour={statusColour}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden"
      // The member's own theme, written on <html> before first paint by the
      // layout's script (see lib/theme splashBootstrapScript). Signed-out
      // visitors and the sign-in pages have none, and get the cream that the
      // intro and the quiz use.
      style={{ background: 'var(--wf-splash-bg, #FFF9EE)', ['--accent' as string]: 'var(--wf-splash-accent, #F5A623)', ['--accent-rgb' as string]: 'var(--wf-splash-accent-rgb, 245 166 35)', ['--grid-a' as string]: 'var(--wf-splash-grid, 0.22)' }}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {/* The same faint grid the app pages sit on, in this screen's accent, so
            the loading screen and the page that follows are one background. */}
        <div className="app-bg-grid absolute inset-0" />
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[440px] h-[440px] rounded-full bg-accent/[0.12] blur-3xl" />
      </div>
      {/* The burning logo. Its still frame is a 20 KB image that paints at
          once; the clip (the small 400px file) fades in over it when ready. */}
      <BrandVideo small eager inline={!gated} className="relative w-52 h-52 rounded-[34px] shadow-[0_22px_44px_-20px_rgba(120,80,20,0.6)]" />
      {/* Sitting just under the logo. The track is faint;
          the fill is the brand accent with a soft glow so it reads on the
          dark ground without shouting. */}
      <div
        ref={track}
        className="relative mt-7 w-52 h-[4px] rounded-full overflow-hidden"
        style={{ background: 'var(--wf-splash-track, rgba(43,27,18,0.10))' }}
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={START}
      >
        <div
          ref={fill}
          className="h-full w-full rounded-full bg-accent origin-left will-change-transform"
          style={{ transform: `scaleX(${START / 100})` }}
        />
      </div>
      <span className="sr-only" role="status">{label}</span>
    </div>
  );
}
