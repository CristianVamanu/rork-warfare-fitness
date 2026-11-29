/**
 * The home hero artwork for a member, by the sex they gave at sign-up
 * (users.onboarding.sex). Never guessed from a name or a photo.
 *
 * One dashboard; only the picture changes. `phone` is the cut-out used on the
 * phone layout in dark themes, `phoneLight` the same in light themes, and
 * `desktop` the wide banner. A sex with no artwork of its own yet falls back
 * to the neutral set, and the neutral set to the original art, so a missing
 * file can never leave the hero empty. To add artwork, drop the files in
 * public/home/ and fill in the entry below.
 */
export interface HeroArt { phone: string; phoneLight: string; desktop: string }
export type HeroSex = 'male' | 'female' | null | undefined;

const ORIGINAL: HeroArt = { phone: '/home/hero.webp', phoneLight: '/home/hero-light.webp', desktop: '/home/hero-desktop.webp' };
const ART: Record<'male' | 'female' | 'neutral', HeroArt | null> = {
  male: ORIGINAL,
  female: null,    // waiting for the female artwork
  neutral: null,   // waiting for the neutral artwork
};

export function getHeroImage(sex: HeroSex): HeroArt {
  const own = sex === 'male' || sex === 'female' ? ART[sex] : null;
  return own ?? ART.neutral ?? ORIGINAL;
}
