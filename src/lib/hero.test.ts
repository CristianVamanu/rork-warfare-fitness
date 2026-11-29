import { describe, it, expect } from 'vitest';
import { getHeroImage } from './hero';

describe('getHeroImage', () => {
  it('gives every member a complete set of artwork, whatever they answered', () => {
    for (const s of ['male', 'female', null, undefined] as const) {
      const a = getHeroImage(s);
      expect(a.phone && a.phoneLight && a.desktop).toBeTruthy();
    }
  });
  it('uses the male artwork for male members', () => {
    expect(getHeroImage('male').phone).toBe('/home/hero.webp');
  });
});
