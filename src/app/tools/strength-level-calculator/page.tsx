import type { Metadata } from 'next';
import { DEFAULT_STRENGTH_CONFIG } from '@/lib/strength/engine';
import { Hero, MoreTools, Prose } from '../ui';
import { StrengthLevelCalculator } from './StrengthLevelCalculator';

export const metadata: Metadata = {
  title: 'Strength Level Calculator — How Strong Am I?',
  description:
    'Enter one set of bench, squat, deadlift, overhead press, row, pull-ups, dips or push-ups plus your bodyweight. Get a strength score out of 1000, a rank from Recruit to Apex, and the weight you need for the next rank. Free, no account.',
  alternates: { canonical: '/tools/strength-level-calculator' },
  openGraph: {
    title: 'How strong are you?',
    description: 'One set and your bodyweight. A score out of 1000 and a rank from Recruit to Apex.',
    type: 'website',
    images: ['/og-share.jpg'],
  },
};

export default function StrengthLevelPage() {
  const cfg = DEFAULT_STRENGTH_CONFIG;
  return (
    <>
      <Hero kicker="Strength level calculator" title="How strong are you?">
        Enter one set and your bodyweight. You get a score out of 1000, a rank, and the estimated max that takes you
        to the next one. This is the same scoring the Warfare Fitness app uses for Strength Ranks.
      </Hero>
      <StrengthLevelCalculator />
      <Prose>
        <h2>The ranks</h2>
        <ul className="space-y-1.5">
          {cfg.ranks.map((r) => (
            <li key={r.key} className="flex gap-3">
              <span className="w-24 shrink-0 font-bold" style={{ color: r.color }}>{r.name}</span>
              <span className="w-12 shrink-0 tabular-nums text-text-tertiary">{r.min}+</span>
              <span>{r.desc}</span>
            </li>
          ))}
        </ul>
        <h2>How the score works</h2>
        <p>
          Your set is turned into an estimated max with the Epley formula (weight × (1 + reps ÷ 30)). That max is then
          adjusted for your bodyweight, so a lighter lifter and a heavier lifter can be compared fairly, and placed on
          a scale from 1 to 1000 for that lift and your sex.
        </p>
        <p>
          Pull-ups, chin-ups and dips count your bodyweight plus any added weight. Push-ups are scored on reps alone.
        </p>
        <h2>Where the standards come from</h2>
        <p>
          <strong>These are provisional standards set by Warfare Fitness.</strong> They are our own starting anchors
          for each lift, not percentiles measured from a population of lifters, so a rank here does not mean
          &ldquo;stronger than X% of people&rdquo;. Treat it as a consistent yardstick for your own progress.
        </p>
      </Prose>
      <MoreTools current="strength-level-calculator" />
    </>
  );
}
