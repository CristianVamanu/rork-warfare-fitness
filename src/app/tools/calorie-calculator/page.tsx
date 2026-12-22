import type { Metadata } from 'next';
import { Hero, MoreTools, Prose } from '../ui';
import { HealthSources } from '@/components/nutrition/HealthSources';
import { CalorieCalculator } from './CalorieCalculator';

export const metadata: Metadata = {
  title: 'Calorie & Macro Calculator (TDEE) — Free',
  description:
    'Work out your maintenance calories (TDEE), a daily calorie target for fat loss or muscle gain, and your protein, carbs and fat in grams. Uses the Mifflin-St Jeor equation. Free, no account.',
  alternates: { canonical: '/tools/calorie-calculator' },
  openGraph: {
    title: 'How many calories should you eat?',
    description: 'Maintenance calories, a target for your goal, and macros in grams. Free, no account.',
    type: 'website',
    images: ['/og-share.jpg'],
  },
};

export default function CalorieCalculatorPage() {
  return (
    <>
      <Hero kicker="Calorie & macro calculator" title="How many calories should you eat?">
        Enter your details and get your maintenance calories, a daily target for your goal, and macros in grams.
        No account, nothing saved.
      </Hero>
      <CalorieCalculator />
      <HealthSources className="mt-6" />
      <Prose>
        <h2>How this is calculated</h2>
        <p>
          <strong>Resting burn (BMR)</strong> comes from the Mifflin-St Jeor equation: 10 × weight in kg + 6.25 × height
          in cm − 5 × age, plus 5 for men or minus 161 for women.
        </p>
        <p>
          <strong>Maintenance (TDEE)</strong> is BMR multiplied by an activity factor based on how many days a week you
          train: 1.30 for two or fewer, 1.40 for three, 1.475 for four, 1.55 for five and 1.65 for six or more.
        </p>
        <p>
          <strong>Your target</strong> is maintenance minus 500 kcal for fat loss, plus 300 kcal for muscle gain, or
          maintenance itself. The target never goes below 1,400 kcal, and anyone under 18 is never given a deficit.
        </p>
        <p>
          <strong>Macros:</strong> protein is set per kilo of bodyweight (2.2 g for fat loss, 2.0 g to maintain, 1.9 g
          for muscle gain). Fat is 25% of calories for fat loss and 30% otherwise. Carbs are what is left.
        </p>
        <h2>How accurate is it?</h2>
        <p>
          It is an estimate. Equations like this describe an average person of your size, and real people differ from
          the average. Use the number as a starting point, watch your weight for two to three weeks, and adjust.
        </p>
      </Prose>
      <MoreTools current="calorie-calculator" />
    </>
  );
}
