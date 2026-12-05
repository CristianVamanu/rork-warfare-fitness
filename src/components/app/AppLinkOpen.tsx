'use client';

/**
 * A link that opened the phone app (a password reset or confirmation email,
 * a shared challenge) is shown on its own page, not on Home.
 *
 * The apps load the site at one fixed address, so without this a link that
 * launched the app landed on the dashboard and the page it pointed at was
 * lost. The native side reports the link through Capacitor's App plugin;
 * app builds from before that plugin was added simply never report one, and
 * in a browser this does nothing.
 */
import { useEffect } from 'react';
import { isNativeApp } from '@/lib/native/health';
import { appPathFor } from '@/lib/appleAppSite';

const SEEN_KEY = 'wf:launch-link';

export function AppLinkOpen() {
  useEffect(() => {
    if (!isNativeApp()) return;
    let remove: (() => void) | null = null, gone = false;
    const go = (url: string | undefined | null) => {
      const path = url ? appPathFor(url) : null;
      if (!path) return;
      const here = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (path !== here) window.location.assign(path);
    };
    (async () => {
      try {
        // Wrapped, never returned: a Capacitor plugin object answers every property, `then` included.
        const { App } = await import('@capacitor/app');
        const handle = await App.addListener('appUrlOpen', (e: { url?: string }) => go(e?.url));
        if (gone) { void handle.remove(); return; }
        remove = () => { void handle.remove(); };
        // The link the app was started with, acted on once per app session
        // (this page reloads when it navigates, and must not loop).
        const launch = await App.getLaunchUrl().catch(() => null);
        const url = launch?.url;
        if (url) {
          let seen = false;
          try { seen = sessionStorage.getItem(SEEN_KEY) === url; if (!seen) sessionStorage.setItem(SEEN_KEY, url); } catch { seen = true; }
          if (!seen) go(url);
        }
      } catch { /* an app build without the plugin: links open on Home, as before */ }
    })();
    return () => { gone = true; remove?.(); };
  }, []);
  return null;
}
