import { describe, it, expect } from 'vitest';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { resolveTheme, APP_SHELL_PREFIXES, APP_SHELL_BOOTSTRAP_EXCLUDED, themeBootstrapScript } from './theme';

describe('where light mode may show', () => {
  it('is dark everywhere for someone signed out — the bug this fixes', () => {
    // A member switched to light, logged out, and the landing page and
    // login screen were light. Nobody signed out has a preference to honour.
    expect(resolveTheme({ preference: 'signature', signedIn: false, inAppShell: true })).toBe('obsidian');
    expect(resolveTheme({ preference: 'signature', signedIn: false, inAppShell: false })).toBe('obsidian');
  });

  it('is dark on public pages even for a signed-in member who prefers light', () => {
    expect(resolveTheme({ preference: 'signature', signedIn: true, inAppShell: false })).toBe('obsidian');
  });

  it('leaves the document alone until auth has resolved — the flash fix', () => {
    // Before auth resolves, signedIn is false for everyone. Writing 'dark'
    // then stripped the class the pre-hydration script had added, giving
    // a light-mode member light → dark → light on every app-shell load.
    expect(resolveTheme({ preference: 'signature', signedIn: false, inAppShell: false, authResolved: false })).toBeNull();
    expect(resolveTheme({ preference: 'signature', signedIn: false, inAppShell: true, authResolved: false })).toBeNull();
    // ...and decides normally once it has.
    expect(resolveTheme({ preference: 'signature', signedIn: true, inAppShell: true, authResolved: true })).toBe('signature');
    expect(resolveTheme({ preference: 'signature', signedIn: false, inAppShell: true, authResolved: true })).toBe('obsidian');
  });

  it('honours the preference inside the app shell while signed in', () => {
    expect(resolveTheme({ preference: 'signature', signedIn: true, inAppShell: true })).toBe('signature');
    expect(resolveTheme({ preference: 'obsidian', signedIn: true, inAppShell: true })).toBe('obsidian');
  });
});

describe('the pre-hydration path list', () => {
  it('covers every route the (app) layout renders, or says why not', () => {
    // The list only prevents a flash; the layouts do the real scoping. But
    // a route missing from it flashes dark-to-light for every light-mode
    // member on every load, so a new (app) route must be added here or
    // explicitly excused.
    const appDir = join(process.cwd(), 'src', 'app', '(app)');
    const routes = readdirSync(appDir)
      .filter((name) => statSync(join(appDir, name)).isDirectory())
      .map((name) => `/${name}`);
    const missing = routes.filter((r) => !APP_SHELL_PREFIXES.includes(r) && !(r in APP_SHELL_BOOTSTRAP_EXCLUDED));
    expect(missing).toEqual([]);
  });

  it('includes the admin area and never a public route', () => {
    expect(APP_SHELL_PREFIXES).toContain('/admin');
    for (const pub of ['/', '/login', '/onboarding', '/standards', '/programs', '/checkout', '/privacy', '/terms']) {
      expect(APP_SHELL_PREFIXES).not.toContain(pub);
    }
  });

  it('produces a script that only ever ADDS the class, guarded on both flags', () => {
    const s = themeBootstrapScript();
    expect(s).toContain("localStorage.getItem('theme')");
    expect(s).toContain("localStorage.getItem('wf:session')==='1'");
    expect(s).toContain("classList.add('light')");
    expect(s).toContain("setAttribute('data-theme',t)");
    expect(s).not.toContain('classList.remove');
    expect(s.startsWith('try{')).toBe(true);
    expect(s.endsWith('catch(e){}')).toBe(true);
  });

  it('matches a prefix exactly or as a directory, never as a substring', () => {
    // '/dashboard' must match '/dashboard' and '/dashboard/x' but not
    // '/dashboards' — the script uses `p===a[i]||p.indexOf(a[i]+'/')===0`.
    const s = themeBootstrapScript();
    expect(s).toContain("p===a[i]||p.indexOf(a[i]+'/')===0");
  });
});

describe('stored values', () => {
  it('reads the old light/dark toggle as the matching themes', async () => {
    const { normalizeTheme } = await import('./themes');
    expect(normalizeTheme('light')).toBe('signature');
    expect(normalizeTheme('dark')).toBe('obsidian');
    expect(normalizeTheme('neon')).toBe('neon');
    expect(normalizeTheme('nope')).toBeNull();
  });
});

describe('loading screen colours', () => {
  it('gives a dark theme its dark background and a light theme its light one', async () => {
    const { splashColours, splashBootstrapScript } = await import('./theme');
    expect(splashColours('obsidian').bg).toBe('#0A0A0A');
    expect(splashColours('signature').bg).toBe('#FFF9ED');
    expect(splashColours('neon').accentRgb).toBe('22 139 255');
    const s = splashBootstrapScript();
    expect(s).toContain("--wf-splash-bg");
    expect(() => new Function('localStorage', 'location', 'document', s)).not.toThrow();
  });
  it('sets the stored theme on <html> for a signed-in member, and nothing on the sign-in pages', async () => {
    const { splashBootstrapScript } = await import('./theme');
    const run = (path: string, theme: string | null) => {
      const set: Record<string, string> = {};
      new Function('localStorage', 'location', 'document', splashBootstrapScript())(
        { getItem: (k: string) => (k === 'wf:session' ? '1' : theme) }, { pathname: path }, { documentElement: { style: { setProperty: (k: string, v: string) => { set[k] = v; } } } });
      return set;
    };
    expect(run('/', 'obsidian')['--wf-splash-bg']).toBe('#0A0A0A');
    expect(run('/dashboard', 'dark')['--wf-splash-bg']).toBe('#0A0A0A');
    expect(run('/', null)['--wf-splash-bg']).toBe('#FFF9ED');
    expect(run('/login', 'obsidian')['--wf-splash-bg']).toBeUndefined();
  });
});

describe('/start and a saved light theme', () => {
  it('marks the page before the first paint, signed in or not, and only there', async () => {
    const { themeBootstrapScript, isLightTheme } = await import('./theme');
    const run = (path: string, theme: string | null) => {
      const set: string[] = [];
      new Function('localStorage', 'location', 'document', themeBootstrapScript())(
        { getItem: (k: string) => (k === 'theme' ? theme : null) }, { pathname: path }, { documentElement: { setAttribute: (k: string) => { set.push(k); }, classList: { add: () => {} } } });
      return set;
    };
    expect(run('/start', 'signature')).toEqual(['data-start-light']);
    expect(run('/start', 'light')).toEqual(['data-start-light']);
    expect(run('/start', 'obsidian')).toEqual([]);
    expect(run('/start', null)).toEqual([]);
    expect(run('/', 'signature')).toEqual([]);
    expect(isLightTheme(null)).toBe(false);
  });
});
