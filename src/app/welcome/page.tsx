'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/Button';
import { funnelHit } from '@/lib/funnel';

/**
 * What the app is, in five swipes, for someone who has just installed it.
 *
 * A person who downloads the app from the store without ever seeing the
 * website used to land on a sign-in form: a logo, two fields, and nothing to
 * say what they had downloaded. This is the signed-out front door of the
 * phone apps instead (see the member layout). Each slide is one thing the
 * app does, shown with a real screenshot of it.
 *
 * A native horizontal scroller with snap points: the phone's own swipe, no
 * script driving it and no timer moving it on. The dots follow the scroll.
 */
const SLIDES = [
  { img: '/landing/app-training.webp', title: 'Programs Built for You', sub: 'Train with a plan matched to your goals, experience and equipment.' },
  { img: '/landing/app-set.webp', title: 'Every Set, Logged', sub: 'Log weight and reps in seconds, with a target from your last session.' },
  { img: '/landing/app-nutrition.webp', title: 'Nutrition That Fits', sub: 'Calorie and protein targets, with photo and barcode food logging.' },
  { img: '/landing/app-coach.webp', title: 'A Coach in Your Pocket', sub: 'A weekly review of your training, written from your own numbers.' },
  { img: '/landing/app-community.webp', title: 'Train With the Community', sub: 'Challenges, a PR wall and channels with people chasing the same goals.' },
] as const;

export default function WelcomePage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const scroller = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);

  // Someone already signed in has no use for the introduction.
  useEffect(() => { if (!loading && user) router.replace('/dashboard'); }, [loading, user, router]);
  useEffect(() => { funnelHit('visit'); }, []);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onScroll = () => setAt(Math.max(0, Math.min(SLIDES.length - 1, Math.round(el.scrollLeft / el.clientWidth))));
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);
  const goTo = (i: number) => scroller.current?.scrollTo({ left: i * (scroller.current?.clientWidth ?? 0), behavior: 'smooth' });

  return (
    <div className="intro-shell h-[100dvh] flex flex-col overflow-hidden" style={{ background: 'var(--background)' }}>
      <header className="flex-shrink-0 flex items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))] max-w-lg mx-auto w-full">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-wf-light.webp" alt="Warfare Fitness" className="h-[22px] w-auto" />
        <Link href="/login" prefetch className="h-10 px-5 rounded-full flex items-center text-[14px] font-semibold active:opacity-60"
          style={{ background: 'var(--surface)', border: '1px solid var(--border-subtle)', color: 'var(--foreground)' }}>
          Sign In
        </Link>
      </header>

      <div ref={scroller} data-testid="intro-slides" className="no-scrollbar flex-1 min-h-0 flex overflow-x-auto overflow-y-hidden overscroll-x-contain"
        style={{ scrollSnapType: 'x mandatory', WebkitOverflowScrolling: 'touch' }} aria-roledescription="carousel" aria-label="What the app does">
        {SLIDES.map((s, i) => (
          <section key={s.title} className="flex-shrink-0 w-full h-full flex flex-col" style={{ scrollSnapAlign: 'center', scrollSnapStop: 'always' }}
            aria-roledescription="slide" aria-label={`${i + 1} of ${SLIDES.length}`}>
            <div className="px-5 pt-6 max-w-lg mx-auto w-full">
              <h1 className="text-[30px] leading-[1.1] font-extrabold tracking-tight text-balance" style={{ color: 'var(--foreground)' }}>{s.title}</h1>
              <p className="mt-2.5 text-[15.5px] leading-snug" style={{ color: 'var(--text-secondary)' }}>{s.sub}</p>
            </div>
            {/* The app, in a phone. The bottom of it melts into the page so the button below stays clear. */}
            <div className="relative flex-1 min-h-0 mt-5 overflow-hidden">
              <div className="intro-phone absolute left-1/2 top-0 -translate-x-1/2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.img} alt="" width={560} height={1140} className="block w-full h-auto" loading={i === 0 ? 'eager' : 'lazy'} decoding="async" />
                <span aria-hidden className="absolute left-1/2 top-[10px] -translate-x-1/2 w-[30%] h-[22px] rounded-full bg-black" />
              </div>
              <div aria-hidden className="absolute inset-x-0 bottom-0 h-32 pointer-events-none" style={{ background: 'linear-gradient(180deg, transparent, var(--background) 82%)' }} />
            </div>
          </section>
        ))}
      </div>

      {/* onb-cta: lifted clear of the cookie bar while that is showing (globals.css). */}
      <div className="onb-cta flex-shrink-0 px-5 pt-1 pb-[max(1rem,env(safe-area-inset-bottom))] max-w-lg mx-auto w-full">
        <div className="flex justify-center gap-1.5 mb-4" role="tablist" aria-label="Slides">
          {SLIDES.map((s, i) => (
            <button key={s.title} type="button" role="tab" aria-selected={i === at} aria-label={s.title} onClick={() => goTo(i)}
              className="h-[7px] rounded-full transition-[width,background-color] duration-200"
              style={{ width: i === at ? 20 : 7, background: i === at ? 'var(--foreground)' : 'var(--text-tertiary)' }} />
          ))}
        </div>
        <Link href="/onboarding" prefetch className="block">
          <Button fullWidth size="lg">Get Started</Button>
        </Link>
      </div>
    </div>
  );
}
