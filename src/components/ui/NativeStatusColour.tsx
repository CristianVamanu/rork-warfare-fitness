'use client';

/**
 * iPhone app only: keeps <meta name="theme-color"> equal to the page's
 * background. The app's status bar strip (MainViewController.swift) takes
 * that colour, so it matches whichever theme and screen is showing.
 */
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { iosApp } from '@/lib/native/billing';

export function NativeStatusColour() {
  const pathname = usePathname();
  useEffect(() => {
    if (!iosApp()) return;
    const sync = () => {
      // Always a solid colour: a see-through one lets the page show behind the clock.
      // Screens with a see-through body (the workout session) fall back to <html>.
      const solid = (c: string) => {
        const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null;
        const [r, g, b2, al] = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
        if (al !== undefined && al < 0.5) return null;
        return `rgb(${r}, ${g}, ${b2})`;
      };
      // A full-screen overlay (the loading splash) paints over the page, so the
      // strip takes its colour, not the theme's underneath. Hidden ones (the
      // landing page keeps a gated splash in the HTML) do not count.
      const overlay = [...document.querySelectorAll<HTMLElement>('[data-status-colour]')].find((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed' && getComputedStyle(e).display !== 'none');
      // The overlay's painted colour, not the one it declares: the declared one
      // starts as the signed-out cream for a moment on every mount, which showed
      // as a pale strip flashing above a dark splash.
      const painted = overlay ? solid(getComputedStyle(overlay).backgroundColor) : null;
      const bg = painted ?? (overlay?.dataset.statusColour ? overlay.dataset.statusColour : null) ?? solid(getComputedStyle(document.body).backgroundColor) ?? solid(getComputedStyle(document.documentElement).backgroundColor) ?? 'rgb(10, 10, 10)';
      let meta = document.querySelector('meta[name="theme-color"]');
      if (!meta) { meta = document.createElement('meta'); meta.setAttribute('name', 'theme-color'); document.head.appendChild(meta); }
      if (meta.getAttribute('content') !== bg) meta.setAttribute('content', bg);
    };
    // The page background fades to a new theme's colour over a fraction of a
    // second, so reading it once at the moment of the change gives the old
    // theme's colour. Read it again as the fade finishes.
    let timers: ReturnType<typeof setTimeout>[] = [];
    const settle = () => { timers.forEach(clearTimeout); sync(); timers = [150, 350, 700, 1500].map((ms) => setTimeout(sync, ms)); };
    settle();
    // Theme and light/dark changes arrive as class or attribute changes on <html>.
    const mo = new MutationObserver(settle);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    // The splash appearing or going away changes the colour too.
    // Throttled: this fires on every DOM change, so read at most every 250ms.
    let pending = false;
    const mo2 = new MutationObserver(() => { if (pending) return; pending = true; setTimeout(() => { pending = false; sync(); }, 250); });
    mo2.observe(document.body, { childList: true, subtree: true });
    return () => { timers.forEach(clearTimeout); mo.disconnect(); mo2.disconnect(); };
  }, [pathname]);
  return null;
}
