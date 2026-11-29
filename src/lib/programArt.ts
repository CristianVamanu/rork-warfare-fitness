/**
 * Photography for the Training page.
 *
 * A programme's own cover (imageUrl, set in admin) always wins. Otherwise the
 * photo is picked from the programme's goal and who it is written for, so a
 * women's programme shows a woman. Files live in /public/training and are
 * listed in ART: a photo that is not listed is never requested, and the card
 * falls back to its plain surface.
 */
export type ArtGroup = 'muscle' | 'fatloss' | 'strength' | 'endurance' | 'general';

/** Photos present in /public/training. Add the file, then add its name here. */
export const ART: ReadonlySet<string> = new Set<string>([
  'general-f', 'general-m', 'endurance-f', 'endurance-m', 'strength-f',
]);

const GROUP: Record<string, ArtGroup> = { hypertrophy: 'muscle', 'weight-loss': 'fatloss', strength: 'strength', endurance: 'endurance', general: 'general' };

export const artPath = (name: string): string | null => (ART.has(name) ? `/training/${name}.webp` : null);

/** The photo for a programme card, or null when there is none. Pure. */
export function programArt(p: { imageUrl?: string; goal?: string; targetGender?: string }, art: ReadonlySet<string> = ART): string | null {
  if (p.imageUrl) return p.imageUrl;
  const group = GROUP[p.goal ?? ''] ?? 'general';
  const want = p.targetGender === 'female' ? 'f' : 'm';
  for (const name of [`${group}-${want}`, `${group}-${want === 'f' ? 'm' : 'f'}`, `general-${want}`]) if (art.has(name)) return `/training/${name}.webp`;
  return null;
}
