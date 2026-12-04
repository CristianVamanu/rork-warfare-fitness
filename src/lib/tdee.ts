import type { FitnessGoal, ExperienceLevel, BiologicalSex } from '@/types';
import type { UserGoals } from '@/types';

// Training days per week is a proxy for activity level, not a direct
// measurement of it — the classic 1.375/1.55/1.725/1.9 textbook scale
// assumes that multiplier reflects the person's *entire* day, which only
// holds for someone with a physically demanding lifestyle outside the gym
// too. Someone training 5x/week for an hour but sitting at a desk the
// other 23 hours isn't "active" all day the way 1.725 assumes — that
// systematically overestimates maintenance for the typical user here (an
// office worker who lifts), leading to a maintenance number that feels
// implausibly high. These are recalibrated more conservatively so the
// baseline defaults toward slightly under- rather than over-estimating.
const ACTIVITY_MULTIPLIER: Record<number, number> = {
  2: 1.30,
  3: 1.40,
  4: 1.475,
  5: 1.55,
  6: 1.65,
};

const GOAL_ADJUSTMENT: Record<FitnessGoal, number> = {
  // Selection prep is work capacity, not a scale target: eat at maintenance
  // and let the running and rucking do the shaping.
  'military-prep':   0,
  // 500 kcal/day is what the "about half a kilo a week" timeline in
  // estimateWeightGoalTimeline assumes; at 300 the promise ran ~40% fast.
  'lose-fat':      -500,
  'recomposition':   0,
  'build-muscle':  +300,
  'strength':      +200,
};

// BMR-scale, NOT maintenance-scale. These are fed into the same
// `bmr * activityMult` formula as the real Mifflin-St Jeor result below, so
// maintenance-magnitude numbers here (the previous 2000/2300/2600) got
// multiplied by the activity factor a second time — a beginner training 3x
// landed at 2000 x 1.40 = 2800 maintenance and a 3100 kcal build-muscle
// target, roughly 30% over what Mifflin-St Jeor gives the same person
// (~1700 BMR -> ~2380 maintenance). Only ever used when the biometrics step
// was skipped entirely, so real-biometrics users were never affected.
const BASE_BMR: Record<ExperienceLevel, number> = {
  beginner:      1600,
  intermediate:  1700,
  advanced:      1800,
};

// Grams of protein per kg of bodyweight — the actual evidence-based way to
// set a protein target (commonly cited range: ~1.6-2.2 g/kg for muscle
// building, higher end favored in a cut to preserve lean mass). This used
// to be a flat % of total calories instead, which meant protein scaled
// with whatever the calorie target happened to be rather than the
// person's actual size — e.g. an 80kg male on build-muscle (30% of a
// ~2880 kcal target) worked out to 216g, i.e. 2.7 g/kg: well above the
// accepted range, and it gets worse for anyone lighter running a surplus.
const PROTEIN_G_PER_KG: Record<FitnessGoal, number> = {
  // High-volume running plus calisthenics: enough to hold muscle through the
  // mileage, without the surplus-scale intake a bulk needs.
  'military-prep': 1.8,
  'lose-fat':      2.2,
  'build-muscle':  1.9,
  'strength':      1.9,
  'recomposition': 2.0,
};

// Used only when biometrics were skipped entirely and there's no bodyweight
// to compute g/kg from — a reasonable flat default rather than reverting to
// the old %-of-calories method for just this one fallback path.
const FLAT_PROTEIN_G_NO_BIOMETRICS = 150;

export interface Biometrics {
  sex: BiologicalSex;
  age: number;
  heightCm: number;
  weightKg: number;
}

/**
 * Rebuilds the inputs to estimateNutritionTargets from a saved user document.
 *
 * Onboarding merges its answers flat onto the user doc (fitnessGoal,
 * experience, trainingDays, sex, age, heightCm are top-level fields, see
 * saveOnboardingData). An older reader expected them under a nested
 * `onboarding` object that nothing ever wrote, so the weigh-in recalculation
 * silently skipped every member. Both shapes are accepted here.
 */
export function nutritionInputsFromProfile(
  data: Record<string, unknown> | undefined,
  weightKg: number,
): { goal: FitnessGoal; experience: ExperienceLevel; trainingDays: number; biometrics?: Biometrics } | null {
  if (!data) return null;
  const nested = (data.onboarding ?? {}) as Record<string, unknown>;
  const pick = <T,>(k: string): T | undefined => (data[k] ?? nested[k]) as T | undefined;
  const goal = pick<FitnessGoal>('fitnessGoal');
  const experience = pick<ExperienceLevel>('experience');
  const trainingDays = Number(pick<number>('trainingDays'));
  if (!goal || !experience || !Number.isFinite(trainingDays) || trainingDays <= 0) return null;
  const sex = pick<BiologicalSex>('sex');
  const age = Number(pick<number>('age'));
  const heightCm = Number(pick<number>('heightCm'));
  const biometrics = (sex === 'male' || sex === 'female') && age > 0 && heightCm > 0 && weightKg > 0
    ? { sex, age, heightCm, weightKg }
    : undefined;
  return { goal, experience, trainingDays, biometrics };
}

/** Under 18 by the age given (13 is the youngest the app accepts). No age given is not treated as a minor. */
export function isMinor(age: number | undefined | null): boolean {
  return typeof age === 'number' && Number.isFinite(age) && age > 0 && age < 18;
}

export interface NutritionTargets extends UserGoals {
  /** Estimated Basal Metabolic Rate — calories burned at total rest. */
  bmr: number;
  /** Total Daily Energy Expenditure at maintenance — the "eat this to stay the same weight" number. */
  maintenanceCalories: number;
  /** Positive = surplus (bulking), negative = deficit (cutting), 0 = at maintenance. */
  calorieAdjustment: number;
  usedRealBiometrics: boolean;
}

/**
 * Core calorie/macro math — deterministic, not left to an LLM, because
 * arithmetic like this needs to be exactly right every time, not
 * approximately right most of the time. Mifflin-St Jeor for BMR (the
 * modern standard, more accurate than the older Harris-Benedict equation),
 * an activity multiplier from training frequency, then a goal-based
 * adjustment off that maintenance number.
 */
export function estimateNutritionTargets(
  goal: FitnessGoal,
  experience: ExperienceLevel,
  trainingDays: number,
  biometrics?: Biometrics
): NutritionTargets {
  // Clamped, not `?? 1.55` — the table only has keys 2-6, and that fallback
  // was the FIVE-day value, so an out-of-range input scored higher than a
  // real 3- or 4-day trainee: trainingDays=1 got 1.55 vs a 4-day user's
  // 1.475. Clamping keeps the curve monotonic at both ends.
  const clampedDays = Math.min(6, Math.max(2, Math.round(trainingDays) || 3));
  const activityMult = ACTIVITY_MULTIPLIER[clampedDays];
  const usedRealBiometrics = !!biometrics;

  let bmr: number;
  if (biometrics) {
    const { sex, age, heightCm, weightKg } = biometrics;
    bmr = sex === 'male'
      ? 10 * weightKg + 6.25 * heightCm - 5 * age + 5
      : 10 * weightKg + 6.25 * heightCm - 5 * age - 161;
  } else {
    // No biometrics at all (step skipped) — flat per-experience-level guess
    bmr = BASE_BMR[experience] ?? 1700;
  }
  bmr = Math.round(bmr);

  const maintenanceCalories = Math.round(bmr * activityMult);
  // Under 18: never a calorie deficit. A growing body is not put on a cut by
  // an app; a fat-loss goal trains as normal and eats at maintenance.
  const calorieAdjustment = isMinor(biometrics?.age) ? Math.max(0, GOAL_ADJUSTMENT[goal] ?? 0) : (GOAL_ADJUSTMENT[goal] ?? 0);
  const calories = Math.max(1400, maintenanceCalories + calorieAdjustment);

  // Protein: g/kg bodyweight by goal (see PROTEIN_G_PER_KG above) — fixed
  // to the person's actual size, not a % of whatever the calorie target
  // happens to be. Fat still comes off total calories as a ratio; carbs
  // get whatever's left after protein + fat are both accounted for.
  let fatRatio: number;
  if (goal === 'lose-fat') fatRatio = 0.25;
  else if (goal === 'strength') fatRatio = 0.35;
  else fatRatio = 0.30;

  const protein = biometrics
    ? Math.round(PROTEIN_G_PER_KG[goal] * biometrics.weightKg)
    : FLAT_PROTEIN_G_NO_BIOMETRICS;
  const fat = Math.round((calories * fatRatio) / 9);
  const carbCalories = Math.max(0, calories - protein * 4 - fat * 9);

  return {
    bmr,
    maintenanceCalories,
    calorieAdjustment,
    usedRealBiometrics,
    calories,
    protein,
    carbs: Math.round(carbCalories / 4),
    fat,
    water: Math.round(trainingDays >= 5 ? 3500 : trainingDays >= 3 ? 3000 : 2500),
  };
}

/** Backwards-compatible wrapper — just the four goal numbers, no breakdown. */
export function estimateGoals(
  goal: FitnessGoal,
  experience: ExperienceLevel,
  trainingDays: number,
  biometrics?: Biometrics
): UserGoals {
  const { calories, protein, carbs, fat, water } = estimateNutritionTargets(goal, experience, trainingDays, biometrics);
  return { calories, protein, carbs, fat, water };
}

export interface BmiResult {
  bmi: number;
  category: 'Underweight' | 'Healthy' | 'Overweight' | 'Obese';
  healthyWeightRangeKg: [number, number];
}

/** Standard WHO BMI calculation and category bands. */
export function calculateBmi(heightCm: number, weightKg: number): BmiResult {
  const heightM = heightCm / 100;
  const bmi = Math.round((weightKg / (heightM * heightM)) * 10) / 10;
  const category: BmiResult['category'] =
    bmi < 18.5 ? 'Underweight' :
    bmi < 25 ? 'Healthy' :
    bmi < 30 ? 'Overweight' : 'Obese';
  const healthyWeightRangeKg: [number, number] = [
    Math.round(18.5 * heightM * heightM * 10) / 10,
    Math.round(24.9 * heightM * heightM * 10) / 10,
  ];
  return { bmi, category, healthyWeightRangeKg };
}

export interface WeightGoalTimeline {
  weeksToGoal: number;   // 0 if already at (or within 0.5kg of) goal
  monthsToGoal: number;  // rounded to 1 decimal, derived from weeksToGoal
  weightChangeKg: number; // negative = needs to lose, positive = needs to gain
  direction: 'lose' | 'gain' | 'maintain';
}

/**
 * Generalized version of estimateBmiTimeline's rate assumptions
 * (0.5kg/week loss, 0.25kg/week lean gain) applied to a user-chosen target
 * weight instead of the BMI-healthy-range boundary — this is what actually
 * powers the onboarding "reach your goal in X months" estimate, since most
 * users have a specific number in mind, not just "somewhere in a healthy
 * BMI band."
 */
export function estimateWeightGoalTimeline(currentWeightKg: number, targetWeightKg: number): WeightGoalTimeline {
  const diff = targetWeightKg - currentWeightKg;
  if (Math.abs(diff) < 0.5) return { weeksToGoal: 0, monthsToGoal: 0, weightChangeKg: 0, direction: 'maintain' };

  const direction: WeightGoalTimeline['direction'] = diff < 0 ? 'lose' : 'gain';
  const weeklyRateKg = direction === 'lose' ? 0.5 : 0.25;
  const weeksToGoal = Math.ceil(Math.abs(diff) / weeklyRateKg);
  const monthsToGoal = Math.round((weeksToGoal / 4.345) * 10) / 10;

  return { weeksToGoal, monthsToGoal, weightChangeKg: diff, direction };
}

export interface BmiProjection {
  weeksToHealthy: number | null; // null = already healthy
  weightChangeKg: number; // positive = needs to gain, negative = needs to lose
}

/**
 * Conservative, evidence-based rate of change: ~0.5kg/week for fat loss,
 * ~0.25kg/week for lean weight gain. This is an estimate for motivation,
 * not a medical projection.
 */
export function estimateBmiTimeline(heightCm: number, weightKg: number): BmiProjection {
  const { category, healthyWeightRangeKg } = calculateBmi(heightCm, weightKg);
  if (category === 'Healthy') return { weeksToHealthy: null, weightChangeKg: 0 };

  if (category === 'Underweight') {
    const targetWeight = healthyWeightRangeKg[0];
    const gain = targetWeight - weightKg;
    return { weeksToHealthy: Math.ceil(gain / 0.25), weightChangeKg: gain };
  }

  // Overweight or Obese
  const targetWeight = healthyWeightRangeKg[1];
  const loss = weightKg - targetWeight;
  return { weeksToHealthy: Math.ceil(loss / 0.5), weightChangeKg: -loss };
}
