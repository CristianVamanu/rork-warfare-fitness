import type { Metadata } from 'next';
import { PrintedPack } from '@/components/challenges/PrintedPack';
import Link from 'next/link';
import { getPublicBranding } from '@/lib/publicBranding';
import { SlashNav, Arrow } from '@/components/public/SlashNav';
import s from '@/components/public/slash.module.css';
import { PACK_COLORS } from '@/lib/challengePack';
import { PublicFooter } from '@/components/public/PublicFooter';
import { loadPublicChallenges, type PublicChallenge } from '@/lib/challengesPublic';

export const metadata: Metadata = {
  title: 'Challenges — Warfare Fitness',
  description: 'Open challenges from Warfare Fitness. Pick one, do the work, post your proof. Every result is checked before it counts.',
  alternates: { canonical: '/challenges' },
};

export const revalidate = 60;

/**
 * The public shelf of challenges: every live one, then the closed ones as
 * the record of what people have already done. Each card opens the same
 * share page a member's link opens, and its button goes through onboarding.
 */
export default async function ChallengesIndex() {
  const [items, brand] = await Promise.all([loadPublicChallenges(), getPublicBranding()]);
  const live = items.filter((c) => c.status === 'live');
  const closed = items.filter((c) => c.status !== 'live');
  // The big pack: 75 Hard is the one people already know; without it, the newest.
  const lead = live.find((c) => /75 hard/i.test(c.title)) ?? live[0];
  const sides = live.filter((c) => c !== lead).sort((a, b) => (b.days ?? 0) - (a.days ?? 0));
  const trio = lead ? [sides[1], lead, sides[0]] : [];

  return (
    <div className="bg-black">
      <div className={s.page}>
        <div aria-hidden className={s.slab} />
        <div className={s.in}>
          <SlashNav here="/challenges" appName={brand.appName} />
          <main>
            <header className={s.hero}>
              <p className={s.eye}>Challenges</p>
              <h1 className={s.h1}><span>Talk is free.</span> <b>Proof is earned.</b></h1>
              <p className={s.sub}>Pick a challenge. Do the work. Post your proof. Results that need proof are checked by a human before they count.</p>
              {lead && <Link href={`/challenges/${lead.id}`} className={s.cta}>See {lead.title} <Arrow /></Link>}
              <div className={s.trio}>
                {trio.map((c, i) => c && (
                  <Link key={c.id} href={`/challenges/${c.id}`} aria-label={c.title} style={{ '--d': i - 1, '--s': i === 1 ? 1 : 0.82, zIndex: i === 1 ? 2 : 1 } as React.CSSProperties}><PrintedPack print={c.print} w={250} sheen={i === 1} /></Link>
                ))}
              </div>
            </header>
            {items.length === 0 && (
              <div className={s.none}>
                <h2 className={s.h3}>The next one is loading</h2>
                <p className={s.sub}>Challenges go live inside the app first. Be in it when the next one drops.</p>
                <Link href="/onboarding" className={s.cta}>Get in <Arrow /></Link>
              </div>
            )}
            {/* On a computer the lead challenge is the big pack above, so it is left out of the grid. */}
            {live.length > 0 && <ul className={s.cards}>{[lead, ...live.filter((c) => c !== lead)].map((c) => <Card key={c.id} c={c} lead={c === lead && live.length > 1} />)}</ul>}
            {closed.length > 0 && <section className={s.done}><h2 className={s.h3}>Done and dusted</h2><ul className={s.cards}>{closed.map((c) => <Card key={c.id} c={c} />)}</ul></section>}
          </main>
        </div>
      </div>
      <PublicFooter appName={brand.appName} flush />
    </div>
  );
}

function Card({ c, lead }: { c: PublicChallenge; lead?: boolean }) {
  const cover = c.cover ? (c.cover.type === 'video' ? c.cover.posterURL : c.cover.url) : null;
  const left = c.status === 'live' && c.endsAt ? Math.ceil((new Date(c.endsAt).getTime() - Date.now()) / 86400000) : -1;
  return (
    <li className={lead ? s.lead : undefined}>
      <Link href={`/challenges/${c.id}`} className={s.card} style={{ '--c': PACK_COLORS[c.print.color][1] } as React.CSSProperties}>
        <span className={s.art}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {cover ? <img data-cover src={cover} alt="" loading="lazy" /> : <PrintedPack print={c.print} w={190} sheen={false} />}
        </span>
        <h2 className={s.h3}>{c.title}</h2>
        <p>{c.brief}</p>
        <span className={s.meta}>
          {c.days ? <b>{c.days} days</b> : c.category && <b>{c.category}</b>}
          {left >= 0 && <span>{left === 0 ? 'Ends today' : `${left} days left`}</span>}
          {c.entryCount > 0 && <span>{c.entryCount} entered</span>}
          {c.verifiedCount > 0 && <span>{c.verifiedCount} finished</span>}
        </span>
      </Link>
    </li>
  );
}
