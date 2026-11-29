import { describe, it, expect } from 'vitest';
import { programArt } from './programArt';

const all = new Set(['muscle-m', 'muscle-f', 'fatloss-m', 'general-m', 'general-f']);

describe('programme photos', () => {
  it('uses the programme cover when the admin set one', () => expect(programArt({ imageUrl: 'https://x/y.jpg', goal: 'strength' }, all)).toBe('https://x/y.jpg'));
  it('shows a woman for a women\'s programme and a man otherwise', () => {
    expect(programArt({ goal: 'hypertrophy', targetGender: 'female' }, all)).toBe('/training/muscle-f.webp');
    expect(programArt({ goal: 'hypertrophy', targetGender: 'male' }, all)).toBe('/training/muscle-m.webp');
    expect(programArt({ goal: 'hypertrophy' }, all)).toBe('/training/muscle-m.webp');
  });
  it('falls back sensibly when a photo is missing', () => {
    expect(programArt({ goal: 'weight-loss', targetGender: 'female' }, all)).toBe('/training/fatloss-m.webp');
    expect(programArt({ goal: 'strength', targetGender: 'female' }, all)).toBe('/training/general-f.webp');
    expect(programArt({ goal: 'unknown' }, all)).toBe('/training/general-m.webp');
    expect(programArt({ goal: 'strength' }, new Set())).toBeNull();
  });
});
