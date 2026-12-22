import { describe, expect, it } from 'vitest';
import { HEALTH_SOURCES } from './healthSources';
import { estimateNutritionTargets } from './tdee';
import type { FitnessGoal } from '@/types';

const GOALS: FitnessGoal[] = ['military-prep', 'lose-fat', 'recomposition', 'build-muscle', 'strength'];
const body = { sex: 'male' as const, age: 30, heightCm: 180, weightKg: 100 };
const all = GOALS.flatMap((g) => [2, 3, 4, 5, 6].map((d) => estimateNutritionTargets(g, 'intermediate', d, body)));
const text = (t: string) => HEALTH_SOURCES.find((s) => s.title === t)!.text;

describe('health sources match the maths', () => {
  it('gives every number a real source link', () => {
    for (const s of HEALTH_SOURCES) {
      expect(s.links.length).toBeGreaterThan(0);
      for (const l of s.links) expect(l.url).toMatch(/^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/\d+\/$/);
    }
  });

  it('states the protein range the app uses', () => {
    const perKg = all.map((n) => n.protein / body.weightKg);
    expect(text('Protein')).toContain(`${Math.min(...perKg).toFixed(1)} to ${Math.max(...perKg).toFixed(1)} g per kg`);
  });

  it('states the fat range the app uses', () => {
    const pct = all.map((n) => Math.round((n.fat * 9 * 100) / n.calories));
    expect(text('Fat and carbs')).toContain(`${Math.min(...pct)}% to ${Math.max(...pct)}% of your calories`);
  });

  it('states the water range and the calorie changes the app uses', () => {
    const l = all.map((n) => n.water / 1000);
    expect(text('Water')).toContain(`${Math.min(...l)} to ${Math.max(...l)} litres`);
    const up = all.map((n) => n.calorieAdjustment).filter((n) => n > 0);
    expect(text('Your daily calorie target')).toContain(`take off ${-Math.min(...all.map((n) => n.calorieAdjustment))} a day`);
    expect(text('Your daily calorie target')).toContain(`add ${Math.min(...up)} to ${Math.max(...up)}`);
  });
});
