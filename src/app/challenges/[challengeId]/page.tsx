import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { getPublicBranding } from '@/lib/publicBranding';
import { SlashNav } from '@/components/public/SlashNav';
import { PublicFooter } from '@/components/public/PublicFooter';
import { ChallengeDeck } from '@/components/public/ChallengeDeck';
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
  // The same order as the list page, opened on this one. A closed challenge joins the open ones.
  const open = all.filter((o) => o.status === 'live').sort((a, b) => Number(/75 hard/i.test(b.title)) - Number(/75 hard/i.test(a.title)));
  const at = open.findIndex((o) => o.id === c.id);
  const items = at < 0 ? [c, ...open] : open;

  return (
    <div className="bg-black">
      <div className={s.page}>
        <div aria-hidden className={s.slab} />
        <div className={s.in}>
          <SlashNav here="/challenges" appName={brand.appName} />
          <main className={s.one}>
            <Link href="/challenges" className={s.back}><ArrowLeft aria-hidden className="w-5 h-5" /> All challenges</Link>
            <ChallengeDeck items={items} start={Math.max(0, at)} shared refCode={ref ?? null} from={referrerName} />
          </main>
        </div>
      </div>
      <PublicFooter appName={brand.appName} flush />
    </div>
  );
}
