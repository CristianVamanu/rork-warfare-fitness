import type { Metadata } from 'next';
import { Hero, MoreTools, Prose } from '../ui';
import { OneRepMaxCalculator } from './OneRepMaxCalculator';

export const metadata: Metadata = {
  title: 'One-Rep Max Calculator (1RM) — Free',
  description:
    'Estimate your one-rep max from any set using the Epley formula. See the weight to load for 2 to 12 reps and for every percentage of your max. Free, kg or lbs, no account.',
  alternates: { canonical: '/tools/one-rep-max-calculator' },
  openGraph: {
    title: 'One-rep max calculator',
    description: 'Estimate your 1RM from any set and get the weights for every rep range.',
    type: 'website',
    images: ['/og-share.jpg'],
  },
};

export default function OneRepMaxPage() {
  return (
    <>
      <Hero kicker="1RM calculator" title="What is your one-rep max?">
        Enter the weight you lifted and how many reps you got. You get an estimated max and the weights to load for
        every rep range, without having to test a risky single.
      </Hero>
      <OneRepMaxCalculator />
      <Prose>
        <h2>How this is calculated</h2>
        <p>
          This uses the <strong>Epley formula</strong>: estimated max = weight × (1 + reps ÷ 30). So 100 kg for 5 reps
          gives 100 × (1 + 5 ÷ 30) = about 117 kg. If you enter a single rep, your max is simply the weight you lifted.
        </p>
        <p>
          The rep table runs the same formula backwards: it shows the weight that formula predicts you can lift for
          each number of reps, rounded to the nearest 2.5 kg or 5 lb.
        </p>
        <h2>How accurate is it?</h2>
        <p>
          Estimates are closest when the set was hard and short. A set of 2 to 6 reps taken near failure gives a much
          better estimate than a set of 15. If you stopped with reps to spare, your real max is higher than shown.
        </p>
      </Prose>
      <MoreTools current="one-rep-max-calculator" />
    </>
  );
}
