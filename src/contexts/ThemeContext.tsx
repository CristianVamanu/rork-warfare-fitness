'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { getMembershipConfig } from '@/lib/firestore';
import { useAuth } from '@/contexts/AuthContext';
import { resolveTheme, type Theme, applySplashColours } from '@/lib/theme';
import { DEFAULT_THEME, normalizeTheme, themeById, type ThemeId } from '@/lib/themes';

/**
 * The member's theme preference, and where it is allowed to show.
 *
 * Two things were wrong here.
 *
 * The preference was applied to the whole site. This provider read
 * localStorage on mount and put the `light` class on <html> on every page
 * for anyone, so a member who switched to light and signed out left the
 * landing page, login and every public page in light mode for good. The
 * class is now set from resolveTheme (lib/theme): the preference applies
 * only inside the app shell — the member and admin layouts mount
 * <AppThemeScope /> to say so — and only while signed in. Sign out, or
 * step onto a public page, and the site is dark again. The preference is
 * kept, so it is back the instant they sign in.
 *
 * And the Firestore sync was dead. The provider sat OUTSIDE AuthProvider
 * in the root layout, so its useAuth() only ever saw the context default
 * (user: null): the "load the saved theme on login" effect never ran and
 * the toggle never persisted. It now sits inside AuthProvider.
 */

interface ThemeContextValue {
  /** The saved preference — what the toggle shows, not what is on screen. */
  theme: Theme;
  /** Apply and save a theme. Instant: no reload, no navigation, no remount. */
  setTheme: (id: ThemeId) => void;
  /** The old light/dark switch: Signature Orange <-> Obsidian. */
  toggleTheme: () => void;
  /** Set by AppThemeScope. Not for pages. */
  setInAppShell: (v: boolean) => void;
  /** Set by PublicThemeScope. Not for pages. */
  setPublicScope: (v: boolean) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: DEFAULT_THEME,
  setTheme: () => {},
  toggleTheme: () => {},
  setInAppShell: () => {},
  setPublicScope: () => {},
});

function applyTheme(t: ThemeId) {
  const d = document.documentElement;
  d.setAttribute('data-theme', t);
  d.classList.toggle('light', themeById(t).mode === 'light');
  applySplashColours(t); // the loading screen follows the same theme
}

/** publicTheme: the default theme set in Admin, worn by the intro, the quiz and the sign-in pages. */
export function ThemeProvider({ children, publicTheme = DEFAULT_THEME }: { children: React.ReactNode; publicTheme?: ThemeId }) {
  // Read synchronously on the client so the first evaluation already knows
  // the preference, rather than deciding 'dark' and correcting a tick later.
  // Renders no markup from this value, so there is nothing to mismatch.
  const [preference, setPreference] = useState<Theme>(() => {
    if (typeof window === 'undefined') return DEFAULT_THEME;
    try { return normalizeTheme(localStorage.getItem('theme')) ?? DEFAULT_THEME; } catch { return DEFAULT_THEME; }
  });
  const [inAppShell, setInAppShell] = useState(false);
  // The intro and the sign-up quiz are public pages that wear the default theme
  // from Admin (PublicThemeScope), so a new member's first screens match the
  // app they land in. Every other public page stays dark.
  const [publicScope, setPublicScope] = useState(false);
  const { user, loading } = useAuth();
  const signedIn = !!user;

  // When the user signs in: their saved theme from Firestore.
  useEffect(() => {
    if (!user) return;
    getDoc(doc(db, 'userPreferences', user.uid))
      .then((snap) => {
        const saved = snap.exists() ? normalizeTheme(snap.data()?.theme) : null;
        if (saved) {
          setPreference(saved);
          try { localStorage.setItem('theme', saved); } catch { /* ignore */ }
          return;
        }
        // No choice of their own yet: the default the admin set, never the
        // theme the last person signed in on this device happened to pick.
        return getMembershipConfig().catch(() => null).then((cfg) => {
          const def = normalizeTheme(cfg?.defaultTheme) ?? DEFAULT_THEME;
          setPreference(def);
          try { localStorage.setItem('theme', def); } catch { /* ignore */ }
        });
      })
      .catch(() => {});
  }, [user]);

  // The one place the class is written. Re-evaluated whenever the
  // preference, the session or the shell changes — which is what makes
  // signing out, or navigating to a public page, snap back to dark.
  // Null while auth is still resolving: the pre-hydration script has
  // already set the right class for this load, and writing 'dark' here
  // before the session is known would strip it and flash.
  useEffect(() => {
    if (publicScope && !inAppShell) { applyTheme(publicTheme); return; }
    const t = resolveTheme({ preference, signedIn, inAppShell, authResolved: !loading });
    if (!t) return;
    // Public pages keep the site's own dark look: no theme attribute at all.
    if (!signedIn || !inAppShell) { document.documentElement.removeAttribute('data-theme'); document.documentElement.classList.remove('light'); return; }
    applyTheme(t);
  }, [preference, signedIn, inAppShell, loading, publicScope, publicTheme]);

  // The account's saved theme is the authority; localStorage only makes the
  // first paint right before Firestore answers.
  const setTheme = useCallback((id: ThemeId) => {
    setPreference(id);
    try { localStorage.setItem('theme', id); } catch { /* ignore */ }
    if (user) setDoc(doc(db, 'userPreferences', user.uid), { theme: id }, { merge: true }).catch(() => {});
  }, [user]);
  const toggleTheme = useCallback(() => {
    setTheme(themeById(preference).mode === 'light' ? 'obsidian' : 'signature');
  }, [preference, setTheme]);

  return (
    <ThemeContext.Provider value={{ theme: preference, setTheme, toggleTheme, setInAppShell, setPublicScope }}>
      {children}
    </ThemeContext.Provider>
  );
}

/**
 * Mounted by the app and admin layouts, nowhere else. While it is mounted
 * the member's preference may show; when the layout unmounts (a navigation
 * to a public page) the flag clears and the site goes dark. Scoping by
 * layout rather than by path means a route can never be misclassified —
 * whichever layout renders decides.
 */
export function AppThemeScope() {
  const { setInAppShell } = useContext(ThemeContext);
  useEffect(() => {
    setInAppShell(true);
    return () => setInAppShell(false);
  }, [setInAppShell]);
  return null;
}

/**
 * Mounted by the intro and the onboarding quiz: while it is on screen the
 * page wears the default theme set in Admin, whoever is looking. Unmounting hands the
 * decision back to the usual rule (dark for public pages).
 */
export function PublicThemeScope() {
  const { setPublicScope } = useContext(ThemeContext);
  useEffect(() => {
    setPublicScope(true);
    return () => setPublicScope(false);
  }, [setPublicScope]);
  return null;
}

export function useTheme() {
  return useContext(ThemeContext);
}
