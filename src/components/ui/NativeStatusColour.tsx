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
      const bg = getComputedStyle(document.body).backgroundColor;
      if (!bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)') return;
      let meta = document.querySelector('meta[name="theme-color"]');
      if (!meta) { meta = document.createElement('meta'); meta.setAttribute('name', 'theme-color'); document.head.appendChild(meta); }
      if (meta.getAttribute('content') !== bg) meta.setAttribute('content', bg);
    };
    sync();
    const t = setTimeout(sync, 400);
    // Theme and light/dark changes arrive as class or attribute changes on <html>.
    const mo = new MutationObserver(sync);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    return () => { clearTimeout(t); mo.disconnect(); };
  }, [pathname]);
  return null;
}
