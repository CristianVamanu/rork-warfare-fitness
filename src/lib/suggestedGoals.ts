// The calorie and water targets Home shows a member who has not set goals.
//
// It used to show 2,200 kcal and 3,000 ml to everyone, as if they were that
// member's own targets. Now: an estimate from their own details when the
// profile holds enough (lib/tdee, the same maths as their nutrition plan),
// else the adult reference intake for their sex, else the midpoint. The
// screen marks all three as suggested, never as a goal the member chose.
import { estimateNutritionTargets, nutritionInputsFromProfile } from '@/lib/tdee';

// Reference intakes: energy 2,500 kcal men / 2,000 kcal women (the UK and EU
// labelling reference values); water 2.5 L men / 2.0 L women (EFSA adequate
// intake, 2010). Population averages, not advice for one person.
const REFERENCE = { male: { calories: 2500, water: 2500 }, female: { calories: 2000, water: 2000 } } as const;
const MIDPOINT = { calories: 2250, water: 2250 };

export interface SuggestedGoals { calories: number; water: number; basis: 'personal' | 'sex-average' | 'average'; }

export function suggestedGoals(profile: Record<string, unknown> | null | undefined): SuggestedGoals {
  const p = profile ?? {};
  const nested = (p.onboarding ?? {}) as Record<string, unknown>;
  const weightKg = Number(p.currentWeightKg);
  const inputs = Number.isFinite(weightKg) && weightKg > 0 ? nutritionInputsFromProfile(p, weightKg) : null;
  if (inputs?.biometrics) {
    const t = estimateNutritionTargets(inputs.goal, inputs.experience, inputs.trainingDays, inputs.biometrics);
    if (t.calories > 0 && t.water > 0) return { calories: t.calories, water: t.water, basis: 'personal' };
  }
  const sex = p.sex ?? nested.sex;
  if (sex === 'male' || sex === 'female') return { ...REFERENCE[sex], basis: 'sex-average' };
  return { ...MIDPOINT, basis: 'average' };
}
