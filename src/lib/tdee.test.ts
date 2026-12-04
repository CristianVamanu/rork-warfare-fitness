import { describe, it, expect } from 'vitest';
import { isMinor, estimateNutritionTargets, calculateBmi, estimateBmiTimeline, estimateWeightGoalTimeline, nutritionInputsFromProfile } from './tdee';

describe('estimateNutritionTargets', () => {
  it('computes a plausible maintenance for a real profile (regression test for the overestimate bug)', () => {
    // Reported bug: 90kg/181cm male, ~4-5 days/week, was showing ~3100 kcal
    // maintenance — implausibly high because the activity multiplier
    // treated "trains 5x/week" as "active all day." After recalibration,
    // a typical 4-5 day/week case should land meaningfully lower.
    const result = estimateNutritionTargets('recomposition', 'intermediate', 5, {
      sex: 'male', age: 30, heightCm: 181, weightKg: 90,
    });
    expect(result.bmr).toBeCloseTo(1886, 0);
    expect(result.maintenanceCalories).toBeLessThan(3000);
    expect(result.maintenanceCalories).toBeGreaterThan(2700);
  });

  it('applies the Mifflin-St Jeor formula correctly for a male', () => {
    const result = estimateNutritionTargets('recomposition', 'intermediate', 3, {
      sex: 'male', age: 25, heightCm: 180, weightKg: 80,
    });
    // BMR = 10*80 + 6.25*180 - 5*25 + 5 = 800 + 1125 - 125 + 5 = 1805
    expect(result.bmr).toBe(1805);
  });

  it('applies the Mifflin-St Jeor formula correctly for a female', () => {
    const result = estimateNutritionTargets('recomposition', 'intermediate', 3, {
      sex: 'female', age: 25, heightCm: 165, weightKg: 60,
    });
    // BMR = 10*60 + 6.25*165 - 5*25 - 161 = 600 + 1031.25 - 125 - 161 = 1345.25 -> 1345
    expect(result.bmr).toBe(1345);
  });

  it('applies a real deficit for fat loss and a real surplus for muscle gain', () => {
    const biometrics = { sex: 'male' as const, age: 30, heightCm: 178, weightKg: 85 };
    const fatLoss = estimateNutritionTargets('lose-fat', 'intermediate', 4, biometrics);
    const muscleGain = estimateNutritionTargets('build-muscle', 'intermediate', 4, biometrics);
    const maintenance = estimateNutritionTargets('recomposition', 'intermediate', 4, biometrics);

    expect(fatLoss.calories).toBe(maintenance.calories - 500);
    expect(muscleGain.calories).toBe(maintenance.calories + 300);
    expect(fatLoss.calorieAdjustment).toBe(-500);
    expect(muscleGain.calorieAdjustment).toBe(300);
  });

  it('never drops below the 1400 kcal safety floor even at an extreme deficit', () => {
    const result = estimateNutritionTargets('lose-fat', 'beginner', 2, {
      sex: 'female', age: 60, heightCm: 150, weightKg: 45,
    });
    expect(result.calories).toBeGreaterThanOrEqual(1400);
  });

  it('falls back to a flat per-experience estimate when biometrics are skipped', () => {
    const result = estimateNutritionTargets('recomposition', 'beginner', 3, undefined);
    expect(result.usedRealBiometrics).toBe(false);
    expect(result.bmr).toBe(1600); // BASE_BMR.beginner
  });

  it('macro grams always sum back to roughly the target calories', () => {
    const result = estimateNutritionTargets('build-muscle', 'advanced', 6, {
      sex: 'male', age: 28, heightCm: 175, weightKg: 78,
    });
    const recomposedCalories = result.protein * 4 + result.carbs * 4 + result.fat * 9;
    expect(Math.abs(recomposedCalories - result.calories)).toBeLessThan(15);
  });
});

describe('calculateBmi', () => {
  it('classifies a healthy BMI correctly', () => {
    const result = calculateBmi(178, 70);
    expect(result.category).toBe('Healthy');
  });

  it('classifies an underweight BMI correctly', () => {
    const result = calculateBmi(178, 45);
    expect(result.category).toBe('Underweight');
  });

  it('classifies an obese BMI correctly', () => {
    const result = calculateBmi(170, 100);
    expect(result.category).toBe('Obese');
  });
});

describe('estimateBmiTimeline', () => {
  it('returns null weeksToHealthy for an already-healthy BMI', () => {
    const result = estimateBmiTimeline(178, 70);
    expect(result.weeksToHealthy).toBeNull();
    expect(result.weightChangeKg).toBe(0);
  });

  it('projects a positive weight change for an underweight profile', () => {
    const result = estimateBmiTimeline(178, 45);
    expect(result.weightChangeKg).toBeGreaterThan(0);
    expect(result.weeksToHealthy).not.toBeNull();
  });

  it('projects a negative weight change for an overweight profile', () => {
    const result = estimateBmiTimeline(170, 100);
    expect(result.weightChangeKg).toBeLessThan(0);
    expect(result.weeksToHealthy).not.toBeNull();
  });
});

describe('estimateWeightGoalTimeline', () => {
  it('treats a goal within 0.5kg as already reached', () => {
    const result = estimateWeightGoalTimeline(80, 80.2);
    expect(result.direction).toBe('maintain');
    expect(result.weeksToGoal).toBe(0);
  });

  it('estimates a fat-loss timeline at 0.5kg/week', () => {
    const result = estimateWeightGoalTimeline(90, 80);
    expect(result.direction).toBe('lose');
    expect(result.weightChangeKg).toBe(-10);
    expect(result.weeksToGoal).toBe(20); // 10kg / 0.5kg per week
  });

  it('estimates a lean-gain timeline at 0.25kg/week (slower than fat loss)', () => {
    const result = estimateWeightGoalTimeline(70, 75);
    expect(result.direction).toBe('gain');
    expect(result.weightChangeKg).toBe(5);
    expect(result.weeksToGoal).toBe(20); // 5kg / 0.25kg per week
  });

  it('gaining the same amount takes longer than losing it (asymmetric safe rates)', () => {
    const loss = estimateWeightGoalTimeline(90, 85);
    const gain = estimateWeightGoalTimeline(70, 75);
    expect(gain.weeksToGoal).toBeGreaterThan(loss.weeksToGoal);
  });
});

describe('nutritionInputsFromProfile', () => {
  it('reads the flat fields onboarding actually writes', () => {
    const r = nutritionInputsFromProfile({ fitnessGoal: 'lose-fat', experience: 'beginner', trainingDays: 4, sex: 'male', age: 29, heightCm: 180 }, 85);
    expect(r).toEqual({ goal: 'lose-fat', experience: 'beginner', trainingDays: 4, biometrics: { sex: 'male', age: 29, heightCm: 180, weightKg: 85 } });
  });
  it('still accepts the legacy nested shape', () => {
    const r = nutritionInputsFromProfile({ fitnessGoal: 'strength', experience: 'advanced', onboarding: { trainingDays: 5, sex: 'female', age: 40, heightCm: 165 } }, 60);
    expect(r?.trainingDays).toBe(5);
    expect(r?.biometrics?.sex).toBe('female');
  });
  it('drops biometrics but keeps the goal when height or sex is missing', () => {
    const r = nutritionInputsFromProfile({ fitnessGoal: 'build-muscle', experience: 'beginner', trainingDays: 3 }, 70);
    expect(r).toEqual({ goal: 'build-muscle', experience: 'beginner', trainingDays: 3, biometrics: undefined });
  });
  it('returns null when the quiz answers are not there', () => {
    expect(nutritionInputsFromProfile({ experience: 'beginner' }, 70)).toBeNull();
    expect(nutritionInputsFromProfile(undefined, 70)).toBeNull();
  });
});

describe('under 18: no calorie deficit', () => {
  const teen = { sex: 'male' as const, age: 15, heightCm: 172, weightKg: 70 };
  it('a fat-loss goal is set at maintenance, never below it', () => {
    const t = estimateNutritionTargets('lose-fat', 'beginner', 3, teen);
    expect(t.calorieAdjustment).toBe(0);
    expect(t.calories).toBe(Math.max(1400, t.maintenanceCalories));
  });
  it('an adult with the same goal still gets the deficit', () => {
    const a = estimateNutritionTargets('lose-fat', 'beginner', 3, { ...teen, age: 18 });
    expect(a.calorieAdjustment).toBeLessThan(0);
  });
  it('a surplus for building muscle is unchanged, and so is maintenance', () => {
    const adult = { ...teen, age: 25 };
    expect(estimateNutritionTargets('build-muscle', 'beginner', 3, teen).calorieAdjustment)
      .toBe(estimateNutritionTargets('build-muscle', 'beginner', 3, adult).calorieAdjustment);
    expect(estimateNutritionTargets('recomposition', 'beginner', 3, teen).calorieAdjustment).toBe(0);
  });
  it('no age given is not treated as a minor', () => {
    expect(isMinor(undefined)).toBe(false);
    expect(isMinor(17)).toBe(true);
    expect(isMinor(18)).toBe(false);
    expect(estimateNutritionTargets('lose-fat', 'beginner', 3).calorieAdjustment).toBeLessThan(0);
  });
});
