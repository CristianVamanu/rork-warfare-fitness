/**
 * The home hero artwork for a member, by the sex they gave at sign-up
 * (users.onboarding.sex). Never guessed from a name or a photo.
 *
 * One dashboard; only the picture changes. `phone` is the cut-out used on the
 * phone layout in dark themes, `phoneLight` the same in light themes, and
 * `desktop` the wide banner. Files are public/home/hero-{male|female}-{theme}[-desktop].webp;
 * a test checks every combination exists.
 */
import { THEMES, DEFAULT_THEME, type ThemeId } from './themes';

export interface HeroArt { phone: string; phoneLight: string; desktop: string }
export type HeroSex = 'male' | 'female' | null | undefined;

// Transparent cut-outs, one per theme: the model's top is dyed in that theme's
// colour (logo untouched), and the theme's background and glow show behind them.
const set = (sex: 'male' | 'female', theme: ThemeId): HeroArt => ({
  phone: `/home/hero-${sex}-${theme}.webp`, phoneLight: `/home/hero-${sex}-${theme}.webp`, desktop: `/home/hero-${sex}-${theme}-desktop.webp`,
});

/** No neutral artwork yet, so an unanswered sex gets the brand's own model in the Warfare tee. */
export function getHeroImage(sex: HeroSex, theme: ThemeId = DEFAULT_THEME): HeroArt {
  const t = THEMES.some((x) => x.id === theme) ? theme : DEFAULT_THEME;
  return set(sex === 'female' ? 'female' : 'male', t);
}

/**
 * The member's sex as the hero needs it. Onboarding writes its answers at the
 * top of the user document (users.sex); older profiles may hold them under
 * users.onboarding. Top level first, like nutritionInputsFromProfile.
 */
export function heroSexFromProfile(profile: unknown): HeroSex {
  const p = (profile ?? {}) as { sex?: unknown; onboarding?: { sex?: unknown } };
  const v = p.sex ?? p.onboarding?.sex;
  return v === 'male' || v === 'female' ? v : null;
}
