import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PublicFooter } from '@/components/public/PublicFooter';
import { getSystemConfig } from '@/lib/firestore';
import { RIPZ_MOVES, RIPZ_MAX } from '@/lib/ripz';
import { RipzPublic } from './RipzPublic';

type Search = Promise<{ n?: string; m?: string }>;

/** A shared link names the pull, so the preview in a chat shows the number to beat. */
export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const sp = await searchParams;
  const n = Number(sp.n); const move = RIPZ_MOVES.find((m) => m.id === sp.m);
  const shared = move && Number.isInteger(n) && n >= 5 && n <= (move.id === 'plank' ? 300 : RIPZ_MAX);
  const title = shared ? `I pulled ${n} ${move.name.toLowerCase()} on Ripz. What do you get?` : 'Ripz: rip a pack, get your challenge';
  const description = `Pick a pack, swipe to rip it open and pick your level and do what it deals: from 5 reps for beginners up to ${RIPZ_MAX} of push-ups, squats, sit-ups, lunges or mountain climbers. Free, no account.`;
  return { title, description, alternates: { canonical: '/ripz' }, openGraph: { title, description, type: 'website', images: ['/og-share.jpg'] } };
}

export default async function RipzPage() {
  const cfg = await getSystemConfig().catch(() => null);
  const appName = (cfg?.appName as string) || 'Warfare Fitness';
  return (
    <div className="bg-black">
      {/* useSearchParams needs a boundary for the static shell. */}
      <Suspense fallback={<div className="min-h-screen" />}><RipzPublic appName={appName} /></Suspense>
      <PublicFooter appName={appName} flush />
    </div>
  );
}
