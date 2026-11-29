import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { getHeroImage, heroSexFromProfile } from './hero';
import { THEMES } from './themes';

describe('getHeroImage', () => {
  it('has artwork on disk for every sex and theme', () => {
    for (const sex of ['male', 'female', null, undefined] as const) for (const t of THEMES) {
      const a = getHeroImage(sex, t.id);
      for (const f of [a.phone, a.phoneLight, a.desktop]) expect(existsSync(join(process.cwd(), 'public', f))).toBe(true);
    }
  });
  it('picks the model by the member\'s answer and the outfit by the theme', () => {
    expect(getHeroImage('female', 'blush').phone).toBe('/home/hero-female-blush.webp');
    expect(getHeroImage('male', 'neon').phone).toBe('/home/hero-male-neon.webp');
    expect(getHeroImage(undefined, 'mint').phone).toBe('/home/hero-male-mint.webp');
  });
});

describe('heroSexFromProfile', () => {
  it('reads the top-level answer onboarding writes, then the nested one', () => {
    expect(heroSexFromProfile({ sex: 'female' })).toBe('female');            // the bug: this was ignored
    expect(heroSexFromProfile({ onboarding: { sex: 'female' } })).toBe('female');
    expect(heroSexFromProfile({ sex: 'male', onboarding: { sex: 'female' } })).toBe('male');
    expect(heroSexFromProfile({})).toBeNull();
    expect(heroSexFromProfile(null)).toBeNull();
  });
});
