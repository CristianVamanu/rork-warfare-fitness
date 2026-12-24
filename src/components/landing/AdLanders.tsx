'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { funnelHit, landingCampaign } from '@/lib/funnel';

/**
 * Two ad landing pages, tested against the home page:
 *   /start  StartGoal.tsx:  the page IS question one of the quiz.
 *   /see    ShowAppLanding: a silent clip of the app, one button.
 * Each counts in the funnel as "<variant>-<utm_campaign>" (Admin → Funnel).
 */
const LOGO = '/brand/logo-wf-600.webp';

export function useVisit(variant: string) {
  useEffect(() => { funnelHit('visit', landingCampaign(variant)); }, [variant]);
}

function Top() {
  return (
    <header className="lpx-top">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={LOGO} alt="Warfare Fitness" />
      <Link href="/login">Sign in</Link>
    </header>
  );
}

function Facts({ programs }: { programs: number }) {
  return (
    <div className="lpx-facts">
      {[[String(programs), 'training programs'], ['600+', 'exercise videos'], ['2 min', 'to get your plan']].map(([n, l]) => <div key={l}><b>{n}</b><span>{l}</span></div>)}
    </div>
  );
}

const SHOTS = [
  { img: '/landing/app-training.webp', title: 'A plan, day by day', text: 'Matched to your goal and the equipment you have.' },
  { img: '/landing/app-set.webp', title: 'Every set tracked', text: 'Weight, reps, a rest timer and a demo video for each move.' },
  { img: '/landing/app-nutrition.webp', title: 'Food and water', text: 'Scan a meal with the camera and hit your daily targets.' },
];

export function ShowAppLanding({ note, programs }: { note: string; programs: number }) {
  useVisit('see');
  const cta = useRef<HTMLAnchorElement>(null);
  const [pinned, setPinned] = useState(false);
  // Once the main button scrolls away, a slim bar with the same button stays at the top.
  useEffect(() => {
    const el = cta.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setPinned(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <main className="lpx lpx-see">
      <div className="lpx-pin" data-on={pinned ? '1' : '0'} aria-hidden={!pinned}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO} alt="" />
        <Link href="/onboarding" tabIndex={pinned ? 0 : -1}>Build my plan</Link>
      </div>
      <Top />
      <h1 className="lpx-h1 lpx-center">See the app. <span>Then decide.</span></h1>
      {/* Desktop only (hidden on phones by CSS): the headline has room for a line of context. */}
      <p className="lpx-sub lpx-see-sub">Your training plan, every set tracked, food and water, all in one place. Watch it, then build yours in 2 minutes.</p>
      <div className="lpx-video">
        <video src="/videos/lp-clip.mp4" poster="/videos/lp-clip-poster.jpg" autoPlay muted loop playsInline preload="metadata" aria-label="The Warfare Fitness app: dashboard, training plan, workout, nutrition and quests" />
      </div>
      <Link ref={cta} href="/onboarding" className="lpx-cta lpx-cta-main">Build my plan <ArrowRight aria-hidden /></Link>
      <p className="lpx-note lpx-note-main">{note}</p>
      <div className="lpx-shots">
        {SHOTS.map((s, i) => (
          <div key={s.title} className="lpx-shot">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={s.img} alt="" loading="lazy" />
            <div><em>0{i + 1}</em><b>{s.title}</b><p>{s.text}</p></div>
          </div>
        ))}
      </div>
      <Facts programs={programs} />
      <div className="lpx-final">
        <Link href="/onboarding" className="lpx-cta">Build my plan <ArrowRight aria-hidden /></Link>
        <p className="lpx-note">{note}</p>
      </div>
    </main>
  );
}
