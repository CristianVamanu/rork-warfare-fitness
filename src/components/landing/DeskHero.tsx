'use client';

/**
 * The first screen on a computer: five real app screens side by side. Click a
 * phone, or its name underneath, and it comes to the front. Phones and tablets
 * keep their own hero (see WxHero); this one is hidden there and its pictures
 * are never downloaded.
 */
import Link from 'next/link';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { seat } from '@/lib/phoneSeat';
import s from './desk.module.css';

/* eslint-disable @next/next/no-img-element */

export const NOTHING = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const SCREENS = [
  { img: 'nutrition', name: 'Eat', alt: 'Calories, protein and water for the day' },
  { img: 'training', name: 'Train', alt: 'Your program and the next session' },
  { img: 'home', name: 'Today', alt: 'Your day at a glance' },
  { img: 'set', name: 'Log', alt: 'Logging a set' },
  { img: 'coach', name: 'Coach', alt: 'The weekly coach report' },
];

export function DeskHero({ ctaLabel, demo, terms }: { ctaLabel: string; demo: ReactNode; terms?: string | null }) {
  const [front, setFront] = useState(2);
  return (
    <div className={s.hero}>
      <h1 className={`wx-h1 ${s.head}`}><span>Your whole training,</span><span className="wx-o">one app.</span></h1>
      <div className={s.act}>
        <Link href="/onboarding" className="wx-cta">{ctaLabel} <ArrowRight aria-hidden /></Link>
        {demo}
      </div>
      {terms && <p className={s.terms}>{terms}</p>}
      <div className={s.line}>
        {SCREENS.map((x, i) => {
          const d = seat(i, front, SCREENS.length);
          return (
            <button
              key={x.img} type="button" tabIndex={-1} onClick={() => setFront(i)} className={s.phone}
              style={{ '--d': d, '--a': Math.abs(d), zIndex: 9 - Math.abs(d) } as CSSProperties}
            >
              <picture>
                <source media="(max-width: 1023px)" srcSet={NOTHING} />
                <img src={`/landing/app-${x.img}.webp`} alt={x.alt} width={560} height={1140} fetchPriority={i === 2 ? 'high' : undefined} decoding="async" />
              </picture>
            </button>
          );
        })}
      </div>
      <div className={s.tabs} role="group" aria-label="See a screen of the app">
        {SCREENS.map((x, i) => (
          <button key={x.img} type="button" aria-pressed={i === front} onClick={() => setFront(i)}>{x.name}</button>
        ))}
      </div>
    </div>
  );
}
