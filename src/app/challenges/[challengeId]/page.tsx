import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { PrintedPack } from '@/components/challenges/PrintedPack';
import { getPublicBranding } from '@/lib/publicBranding';
import { SlashNav } from '@/components/public/SlashNav';
import { PublicFooter } from '@/components/public/PublicFooter';
import { ChallengeCard, ChallengeMeta } from '@/components/public/ChallengeCard';
import { ChallengeJoinCTA } from '@/components/community/ChallengeJoinCTA';
import s from '@/components/public/slash.module.css';
import { loadPublicChallenge, loadPublicChallenges, loadReferrerName } from '@/lib/challengesPublic';

/**
 * The page a shared challenge link lands on. Public, so a friend with no
 * account sees what they were sent — the cover, the title, the brief —
 * and one button. Signed in, the button opens the challenge
 * in the app; signed out, it goes to onboarding with ?next= pointing back
 * here so the first thing they see after joining is the challenge, and
 * ?ref= so the sharer is credited exactly as a shared program credits them.
 */

export const revalidate = 60;

const getChallenge = loadPublicChallenge;

export async function generateMetadata({ params }: { params: Promise<{ challengeId: string }> }): Promise<Metadata> {
  const { challengeId } = await params;
  const c = await getChallenge(challengeId);
  if (!c) return { title: 'Challenge not found' };
  // The uploaded cover when there is one; otherwise the challenge's own pack, drawn on request.
  const image = (c.cover ? (c.cover.type === 'video' ? c.cover.posterURL : c.cover.url) : null) ?? `/api/og/challenge/${challengeId}`;
  const title = `${c.title} — Warfare Fitness challenge`;
  return {
    title,
    description: c.brief,
    alternates: { canonical: `/challenges/${challengeId}` },
    openGraph: { title, description: c.brief, type: 'article', ...(image ? { images: [{ url: image }] } : {}) },
    twitter: { card: image ? 'summary_large_image' : 'summary', title, description: c.brief, ...(image ? { images: [image] } : {}) },
  };
}

export default async function PublicChallengePage({ params, searchParams }: {
  params: Promise<{ challengeId: string }>;
  searchParams: Promise<{ ref?: string }>;
}) {
  const { challengeId } = await params;
  const { ref } = await searchParams;
  const c = await getChallenge(challengeId);
  if (!c) notFound();

  const [referrerName, brand, all] = await Promise.all([loadReferrerName(ref), getPublicBranding(), loadPublicChallenges()]);
  const live = c.status === 'live';
  const others = all.filter((o) => o.status === 'live' && o.id !== c.id)
    .sort((a, b) => Number(/75 hard/i.test(b.title)) - Number(/75 hard/i.test(a.title))).slice(0, 3);
  // The last word in orange, as the page headlines are: "Iron Discipline / 21", "100 Push-Ups / a Day".
  const [, head, tail] = c.title.trim().match(/^(.*?\S)\s+((?:an?|the)\s+\S+|\S+)$/i) ?? [null, c.title, null];
  const cover = c.cover;

  return (
    <div className="bg-black">
      <div className={s.page}>
        <div aria-hidden className={s.slab} />
        <div className={s.in}>
          <SlashNav here="/challenges" appName={brand.appName} />
          <main className={s.one}>
            <Link href="/challenges" className={s.back}><ArrowLeft aria-hidden className="w-5 h-5" /> All challenges</Link>
            <header className={s.duo}>
              <div className={s.top}>
                <p className={s.eye}>{live ? 'Live challenge' : 'Closed challenge'}{c.category && `, ${c.category}`}</p>
                <h1 className={`${s.h1} ${c.title.length > 34 ? s.long : c.title.length < 9 ? s.short : ''}`}><span>{head}</span>{tail && <> <b>{tail}</b></>}</h1>
              </div>
              <div className={s.pic}>
                {cover?.type === 'video' ? <video src={cover.url} poster={cover.posterURL ?? undefined} muted autoPlay loop playsInline preload="metadata" />
                  // eslint-disable-next-line @next/next/no-img-element
                  : cover ? <img data-cover src={cover.url} alt="" />
                  : <PrintedPack print={c.print} w={320} />}
              </div>
              <div className={s.say}>
                {referrerName && <p className={s.friend}><span>{referrerName}</span> entered this and sent it to you.</p>}
                <p className={s.sub}>{c.brief}</p>
                <ChallengeMeta c={c} />
                <ChallengeJoinCTA challengeId={c.id} live={live} refCode={ref ?? null} />
                <p className={s.fine}>The full rules are inside the app. Results that need proof are checked by a human before they count.</p>
              </div>
            </header>
            {others.length > 0 && (
              <section>
                <h2 className={s.h3}>{live ? 'Not this one?' : 'Still open'}</h2>
                <ul className={s.cards}>{others.map((o) => <ChallengeCard key={o.id} c={o} />)}</ul>
              </section>
            )}
          </main>
        </div>
      </div>
      <PublicFooter appName={brand.appName} flush />
    </div>
  );
}
