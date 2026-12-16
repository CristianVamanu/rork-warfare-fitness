'use client';

/**
 * The public homepage on phones (under 600px), built phone-first: one
 * column, 16px body text, 13px minimum, full-width buttons. The desktop
 * sections it replaces are hidden on phones in globals.css (.mh-*).
 *
 * Presentation only. The button label, its note and the renewal terms come
 * from LandingClient (buildTrialTerms), exactly as the desktop hero gets them.
 * Numbers are real product figures passed in, never invented.
 */
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { ArrowRight, Play, ShieldCheck, Dumbbell, BarChart3, Target, Trophy, Flame, Check, UserRound, ClipboardList, TrendingUp } from 'lucide-react';
import { GooglePlayBadge } from '@/components/ui/GooglePlayBadge';

const GETS = [
  { Icon: Dumbbell, title: 'A plan built for you', text: 'Your goal, your level, your equipment. Every session is set out for you.' },
  { Icon: BarChart3, title: 'Every set tracked', text: 'Weights, reps and streaks, so you can see yourself getting stronger.' },
  { Icon: Flame, title: 'Nutrition that fits', text: 'A calorie target, a food scanner and water tracking in the same app.' },
  { Icon: Trophy, title: 'Challenges that keep you going', text: 'Ripz packs, 30-day challenges and a community to train with.' },
];
const SCREENS = [
  { src: '/landing/app-home.webp', title: 'Your day at a glance', text: 'Streak, today’s workout and what to eat.' },
  { src: '/landing/app-training.webp', title: 'Your program', text: 'Every session planned, with a demo for each move.' },
  { src: '/landing/app-nutrition.webp', title: 'Your nutrition', text: 'Calories, protein and water against your target.' },
];
const STEPS = [
  { Icon: UserRound, title: 'Tell us about you', text: 'Your goal, experience and what equipment you have. Takes about 2 minutes.' },
  { Icon: ClipboardList, title: 'Get your program', text: 'A full training plan and a calorie target, built around your answers.' },
  { Icon: TrendingUp, title: 'Train and track', text: 'Log your sets, keep your streak and watch the numbers climb.' },
];

/**
 * A round fired down the left edge: a muzzle flash on load, then the bullet
 * travels with the scroll and leaves a thin brand-coloured trail behind it.
 * Written straight to the DOM on each frame, so scrolling never re-renders React.
 */
function ScrollBullet() {
  const trail = useRef<HTMLDivElement>(null), round = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const paint = () => {
      raf = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      const track = window.innerHeight - 64 - 40;
      if (trail.current) trail.current.style.transform = `scaleY(${p})`;
      if (round.current) round.current.style.transform = `translate(-50%, ${p * track}px)`;
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(paint); };
    paint();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on); cancelAnimationFrame(raf); };
  }, []);
  return (
    <div className="mh-shot-rail" aria-hidden>
      <div className="mh-flash" />
      <div ref={trail} className="mh-trail" />
      <div ref={round} className="mh-round">
        <svg viewBox="0 0 12 30" width="12" height="30">
          <defs><linearGradient id="mhb" x1="0" x2="1"><stop offset="0" stopColor="#7a4a12" /><stop offset=".45" stopColor="#ffd27a" /><stop offset="1" stopColor="#b8741c" /></linearGradient></defs>
          <path d="M2 0h8v15H2z" fill="url(#mhb)" opacity=".85" />
          <path d="M2 15h8v4c0 5-2 9-4 11-2-2-4-6-4-11z" fill="url(#mhb)" />
        </svg>
      </div>
    </div>
  );
}

const same = (s: string) => s.replace(/[^a-z0-9]/gi, '').toLowerCase();

export function MobileHome({ ctaLabel, ctaNote, disclosure, priceLine, facts, onDemo, playUrl }: {
  ctaLabel: string; ctaNote: string; disclosure?: string | null; priceLine?: string | null;
  facts: { value: string; label: string }[]; onDemo?: () => void; playUrl: string;
}) {
  // The menu and footer link to #top, #features and #screens, which are the
  // desktop sections (hidden on phones). Send those taps to the phone ones.
  useEffect(() => {
    const map: Record<string, string> = { '#top': 'mh-top', '#features': 'mh-features', '#screens': 'mh-screens' };
    const onClick = (e: MouseEvent) => {
      if (window.innerWidth >= 600) return;
      const a = (e.target as HTMLElement).closest('a');
      const id = a && map[a.getAttribute('href') || ''];
      const el = id && document.getElementById(id);
      if (!el) return;
      e.preventDefault();
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
  const terms = disclosure || priceLine;
  const cta = (
    <div className="mh-ctabox">
      <Link href="/onboarding" className="mh-cta">{ctaLabel} <ArrowRight aria-hidden /></Link>
      <p className="mh-note"><ShieldCheck aria-hidden /> {ctaNote}</p>
      {terms && same(terms) !== same(ctaNote) && <p className="mh-terms">{terms}</p>}
    </div>
  );
  return (
    <div className="mh">
      <ScrollBullet />
      <section id="mh-top" className="mh-hero">
        <div className="mh-hero-in">
          <p className="mh-eyebrow">Train · Progress · Have fun</p>
          <h1 className="mh-h1">Build your <span>perfect body</span></h1>
          <p className="mh-lead">Most apps hand you random workouts. We give you a real plan built around you, and show you getting stronger every week. No experience needed.</p>
          {cta}
          {onDemo && <button type="button" onClick={onDemo} className="mh-ghost"><Play aria-hidden /> Watch the demo</button>}
        </div>
        <img src="/landing/phones.webp?v=3" alt="The Warfare Fitness app home screen in dark and light themes" className="mh-phones" width={1806} height={2007} />
      </section>

      {facts.length > 0 && (
        <dl className="mh-facts" aria-label="The product in numbers">
          {facts.map((f) => <div key={f.label}><dt>{f.value}</dt><dd>{f.label}</dd></div>)}
        </dl>
      )}

      <section id="mh-features" className="mh-sec">
        <p className="mh-eyebrow">What you get</p>
        <h2 className="mh-h2">Everything in <span>one app</span></h2>
        <ul className="mh-gets">
          {GETS.map(({ Icon, title, text }) => (
            <li key={title}><span className="mh-ico"><Icon aria-hidden /></span><div><h3>{title}</h3><p>{text}</p></div></li>
          ))}
        </ul>
        <Link href="/programs" className="mh-link">See all programs <ArrowRight aria-hidden /></Link>
      </section>

      <section id="mh-screens" className="mh-sec">
        <p className="mh-eyebrow">Inside the app</p>
        <h2 className="mh-h2">Your <span>command centre</span></h2>
        <div className="mh-swipe" role="list">
          {SCREENS.map((s) => (
            <figure key={s.src} className="mh-shot" role="listitem">
              <img src={s.src} alt={s.title} decoding="async" />
              <figcaption><b>{s.title}</b><span>{s.text}</span></figcaption>
            </figure>
          ))}
        </div>
        <p className="mh-hint">Swipe to see more</p>
      </section>

      <section className="mh-sec">
        <p className="mh-eyebrow">How it works</p>
        <h2 className="mh-h2">Three steps. <span>Then you train.</span></h2>
        <ol className="mh-steps">
          {STEPS.map(({ Icon, title, text }, i) => (
            <li key={title}><span className="mh-step-n">{i + 1}</span><div><h3><Icon aria-hidden /> {title}</h3><p>{text}</p></div></li>
          ))}
        </ol>
      </section>

      <section className="mh-sec mh-ripz">
        <img src="/landing/ripz-cards.webp" alt="" aria-hidden className="mh-ripz-art" width={1224} height={1520} loading="lazy" />
        <p className="mh-eyebrow">Free · no account</p>
        <h2 className="mh-h2">Rip a pack. <span>Do the reps.</span></h2>
        <p className="mh-body">Pick your level, spin the wheel and tear open a pack. It deals your challenge: push-ups, squats, sit-ups, lunges or mountain climbers. Beginners start from 5 reps.</p>
        <Link href="/ripz" className="mh-ghost mh-ghost-link"><Target aria-hidden /> Rip a free pack</Link>
      </section>

      <section className="mh-sec mh-final">
        <h2 className="mh-h2">Your next level <span>starts now.</span></h2>
        <ul className="mh-checks">
          {['A plan built around you', 'Every set and meal tracked', 'Cancel anytime'].map((c) => <li key={c}><Check aria-hidden /> {c}</li>)}
        </ul>
        {cta}
        <div className="mh-store"><GooglePlayBadge href={playUrl} height={52} /></div>
      </section>
    </div>
  );
}
