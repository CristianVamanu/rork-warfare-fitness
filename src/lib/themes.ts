/**
 * The eight app themes. One registry: the header switcher, Profile → Appearance,
 * the provider and the pre-hydration script all read it, so a theme is added in
 * one place.
 *
 * Each theme is a `mode` (light or dark) plus a palette. The mode picks the
 * existing light/dark layer (the `light` class on <html>, which carries every
 * light-mode override in globals.css); the palette is a set of CSS variables
 * under html[data-theme="…"] in globals.css. Components only ever read the
 * variables (var(--accent), bg-accent, rgb(var(--accent-rgb) / .2) …), so a
 * theme reaches every page without any page knowing which one is on.
 */
export type ThemeId = 'signature' | 'obsidian' | 'neon' | 'matrix' | 'cyber' | 'blush' | 'lavender' | 'mint';
export type ThemeMode = 'light' | 'dark';

export interface ThemeDef {
  id: ThemeId;
  name: string;
  mode: ThemeMode;
  /** Three colours for the picker swatch: background, surface, accent. */
  swatch: [string, string, string];
}

export const THEMES: readonly ThemeDef[] = [
  { id: 'signature', name: 'Signature Orange', mode: 'light', swatch: ['#FFF9EE', '#FFFFFF', '#F5A623'] },
  { id: 'obsidian', name: 'Obsidian', mode: 'dark', swatch: ['#0A0A0A', '#1A1A1A', '#F5A623'] },
  { id: 'neon', name: 'Neon Blue', mode: 'dark', swatch: ['#060B1A', '#132042', '#2F8BFF'] },
  { id: 'matrix', name: 'Matrix Green', mode: 'dark', swatch: ['#070B08', '#15201A', '#22C55E'] },
  { id: 'cyber', name: 'Cyber Purple', mode: 'dark', swatch: ['#09060F', '#1B1230', '#A855F7'] },
  { id: 'blush', name: 'Blush Pink', mode: 'light', swatch: ['#FDF1F3', '#FFFFFF', '#E0567A'] },
  { id: 'lavender', name: 'Lavender Dream', mode: 'light', swatch: ['#F5F0FE', '#FFFFFF', '#7C5CF0'] },
  { id: 'mint', name: 'Mint Calm', mode: 'light', swatch: ['#EEFAF7', '#FFFFFF', '#14A38B'] },
];

/** New members start here. */
export const DEFAULT_THEME: ThemeId = 'signature';
/** Signed-out visitors and public pages: the brand's dark look. */
export const PUBLIC_THEME: ThemeId = 'obsidian';

export const themeById = (id: ThemeId): ThemeDef => THEMES.find((t) => t.id === id) ?? THEMES[0];

/**
 * A stored value as a theme. The old light/dark toggle saved 'light' or
 * 'dark'; those map to the two themes that look the same.
 */
export function normalizeTheme(raw: unknown): ThemeId | null {
  if (raw === 'light') return 'signature';
  if (raw === 'dark') return 'obsidian';
  return THEMES.some((t) => t.id === raw) ? (raw as ThemeId) : null;
}
