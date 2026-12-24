import type { Metadata } from 'next';
import Link from 'next/link';
import { getPublicBranding } from '@/lib/publicBranding';
import { SlashNav, Arrow } from '@/components/public/SlashNav';
import s from '@/components/public/slash.module.css';
import { ChallengeDeck } from '@/components/public/ChallengeDeck';
import { ChallengeCard } from '@/components/public/ChallengeCard';
import { PublicFooter } from '@/components/public/PublicFooter';
import { loadPublicChallenges } from '@/lib/challengesPublic';

export const metadata: Metadata = {
  title: 'Challenges — Warfare Fitness',
  description: 'Open challenges from Warfare Fitness. Pick one, do the work, post your proof. Every result is checked before it counts.',
  alternates: { canonical: '/challenges' },
};

export const revalidate = 60;

/**
 * The public shelf of challenges: every live one in the fan, then the
 * closed ones as the record of what people have already done.
 */
export default async function ChallengesIndex() {
  const [items, brand] = await Promise.all([loadPublicChallenges(), getPublicBranding()]);
  const live = items.filter((c) => c.status === 'live');
  const closed = items.filter((c) => c.status !== 'live');
  // 75 Hard in front: it is the one people already know.
  live.sort((a, b) => Number(/75 hard/i.test(b.title)) - Number(/75 hard/i.test(a.title)));

  return (
    <div className="bg-black">
      <div className={s.page}>
        <div aria-hidden className={s.slab} />
        <div className={s.in}>
          <SlashNav here="/challenges" appName={brand.appName} />
          <main>
            {live.length > 0 ? <ChallengeDeck items={live} /> : (
              <>
                <header className={s.hero}>
                  <p className={s.eye}>Challenges</p>
                  <h1 className={s.h1}><span>Talk is free.</span> <b>Proof is earned.</b></h1>
                </header>
                <div className={s.none}>
                  <h2 className={s.h3}>The next one is loading</h2>
                  <p className={s.sub}>Challenges go live inside the app first. Be in it when the next one drops.</p>
                  <Link href="/onboarding" className={s.cta}>Get in <Arrow /></Link>
                </div>
              </>
            )}
            {closed.length > 0 && <section className={s.done}><h2 className={s.h3}>Done and dusted</h2><ul className={s.cards}>{closed.map((c) => <ChallengeCard key={c.id} c={c} />)}</ul></section>}
          </main>
        </div>
      </div>
      <PublicFooter appName={brand.appName} flush />
    </div>
  );
}
