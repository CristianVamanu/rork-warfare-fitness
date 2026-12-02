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
      const bg = solid(getComputedStyle(document.body).backgroundColor) ?? solid(getComputedStyle(document.documentElement).backgroundColor) ?? 'rgb(10, 10, 10)';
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
    return () => { timers.forEach(clearTimeout); mo.disconnect(); };
  }, [pathname]);
  return null;
}
