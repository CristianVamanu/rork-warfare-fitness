import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { PUBLIC_TOOLS } from '@/lib/publicTools';
import { Hero } from './ui';

export const metadata: Metadata = {
  title: 'Free Fitness Calculators — Calories, 1RM, Strength Level',
  description:
    'Free calculators from Warfare Fitness: daily calories and macros, one-rep max, and a strength level score for your lifts. No account, nothing saved.',
  alternates: { canonical: '/tools' },
  openGraph: {
    title: 'Free fitness calculators',
    description: 'Calories and macros, one-rep max, and strength level. No account needed.',
    type: 'website',
    images: ['/og-share.jpg'],
  },
};

export default function ToolsIndexPage() {
  return (
    <>
      <Hero kicker="Free · no account · nothing saved" title="Fitness calculators">
        The same maths the Warfare Fitness app uses, open to anyone. Pick one, enter your numbers, get an answer.
      </Hero>
      <div className="grid gap-3">
        {PUBLIC_TOOLS.map((t) => (
          <Link key={t.slug} href={`/tools/${t.slug}`}
            className="group flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5 hover:border-accent/50 transition-colors">
            <div className="flex-1 min-w-0">
              <h2 className="text-lg font-black text-white tracking-tight">{t.name}</h2>
              <p className="text-sm text-text-secondary mt-1 leading-relaxed">{t.blurb}</p>
            </div>
            <ArrowRight className="w-5 h-5 text-text-tertiary group-hover:text-accent shrink-0" />
          </Link>
        ))}
      </div>
    </>
  );
}
