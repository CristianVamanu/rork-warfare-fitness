import { describe, it, expect } from 'vitest';
import { suggestedGoals } from './suggestedGoals';
import { estimateNutritionTargets } from './tdee';

describe('suggested goals for a member who has set none', () => {
  it('uses their own details when the profile has them', () => {
    const profile = { fitnessGoal: 'lose-fat', experience: 'intermediate', trainingDays: 4, sex: 'male', age: 34, heightCm: 180, currentWeightKg: 92 };
    const want = estimateNutritionTargets('lose-fat' as never, 'intermediate' as never, 4, { sex: 'male', age: 34, heightCm: 180, weightKg: 92 });
    expect(suggestedGoals(profile)).toEqual({ calories: want.calories, water: want.water, basis: 'personal' });
  });
  it('reads onboarding answers saved in the older nested shape', () => {
    const g = suggestedGoals({ currentWeightKg: 60, onboarding: { fitnessGoal: 'lose-fat', experience: 'beginner', trainingDays: 3, sex: 'female', age: 28, heightCm: 165 } });
    expect(g.basis).toBe('personal');
  });
  it('falls back to the reference intake for their sex when details are missing', () => {
    expect(suggestedGoals({ sex: 'male' })).toEqual({ calories: 2500, water: 2500, basis: 'sex-average' });
    expect(suggestedGoals({ onboarding: { sex: 'female' }, currentWeightKg: 60 })).toEqual({ calories: 2000, water: 2000, basis: 'sex-average' });
  });
  it('uses the midpoint when nothing is known', () => {
    expect(suggestedGoals(null)).toEqual({ calories: 2250, water: 2250, basis: 'average' });
    expect(suggestedGoals({})).toEqual({ calories: 2250, water: 2250, basis: 'average' });
  });
});
