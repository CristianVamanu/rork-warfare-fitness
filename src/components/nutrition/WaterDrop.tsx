'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { waterLevelY, waterShare } from '@/lib/waterLevel';
import s from './nutrition.module.css';

const DROP = 'M50 4 C60 28 86 50 86 80 A36 36 0 0 1 14 80 C14 50 40 28 50 4 Z';
const wave = (y: number, a: number) => `M-100 ${y} q12.5 ${-a} 25 0 t25 0 t25 0 t25 0 t25 0 t25 0 t25 0 t25 0 t25 0 t25 0 t25 0 t25 0 V220 H-100 Z`;

/**
 * The glass droplet on the water card. It holds the day's water: empty at
 * nothing, half full at half the goal, full at the goal. When water is added a
 * drop falls in from above, lands, splashes, and the level rises after it.
 */
export function WaterDrop({ ml, goalMl, ready }: { ml: number; goalMl: number; ready: boolean }) {
  const id = useId().replace(/:/g, '');
  const share = waterShare(ml, goalMl);
  const y = waterLevelY(share);
  const last = useRef<number | null>(null);
  // Which pour is on screen. A new key restarts the falling drop on every add.
  const [pour, setPour] = useState(0);
  const [full, setFull] = useState(false);

  useEffect(() => {
    if (!ready) { last.current = null; return; }
    const before = last.current;
    last.current = ml;
    // The first reading of a day is not a pour, and neither is a removal.
    if (before === null || ml <= before) { if (ml < goalMl) setFull(false); return; }
    setPour((n) => n + 1);
    if (before < goalMl && ml >= goalMl) setFull(true);
  }, [ml, goalMl, ready]);

  return (
    <div className={s.dropBox} data-full={full || undefined} role="img" aria-label={`${Math.round(share * 100)}% of your water goal`}>
      <svg viewBox="-30 -26 160 180" className={s.dropSvg} aria-hidden>
        <defs>
          <clipPath id={`${id}c`}><path d={DROP} /></clipPath>
          <linearGradient id={`${id}w`} gradientUnits="userSpaceOnUse" x1="0" y1="58" x2="0" y2="125">
            <stop offset="0" stopColor="var(--accent-light)" stopOpacity=".72" />
            <stop offset=".3" stopColor="var(--accent)" stopOpacity=".5" />
            <stop offset="1" stopColor="var(--accent-deep)" stopOpacity=".8" />
          </linearGradient>
          <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" className={s.glassA} /><stop offset=".55" className={s.glassB} /><stop offset="1" className={s.glassC} />
          </linearGradient>
          <radialGradient id={`${id}f`}><stop offset="0" stopColor="var(--accent)" stopOpacity=".5" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" /></radialGradient>
        </defs>

        {/* The pool it stands on */}
        <ellipse cx="50" cy="124" rx="78" ry="21" fill={`url(#${id}f)`} />
        {[30, 47, 64, 78].map((r, i) => <ellipse key={r} cx="50" cy="124" rx={r} ry={r * .25} className={s.ring} style={{ opacity: .85 - i * .2 }} />)}
        {pour > 0 && [0, 1].map((i) => <ellipse key={`${pour}-${i}`} cx="50" cy="124" rx="78" ry="19.5" className={s.ripple} style={{ animationDelay: `${.55 + i * .22}s` }} />)}

        <path d={DROP} className={s.glass} />
        <g clipPath={`url(#${id}c)`}>
          <g className={s.level} style={{ transform: `translateY(${(share > 0 ? y : 122) - 60}px)` }}>
            <g key={pour} className={pour > 0 ? s.slosh : undefined}>
              <path d={wave(60, 5)} className={s.waveBack} fill="var(--accent-deep)" opacity=".45" />
              <path d={wave(61, 4)} className={s.waveFront} fill={`url(#${id}w)`} stroke="var(--accent-light)" strokeWidth="1.4" />
            </g>
          </g>
          {pour > 0 && (
            <g key={`b${pour}`} className={s.bubbles}>
              {[[38, 2.2], [52, 1.5], [63, 2.6], [45, 1.3], [57, 1.8]].map(([cx, r], i) => <circle key={cx} cx={cx} cy="112" r={r} style={{ animationDelay: `${.6 + i * .13}s` }} />)}
            </g>
          )}
          {/* Light gathered at the foot of the glass */}
          <ellipse cx="56" cy="108" rx="22" ry="9" fill={`url(#${id}f)`} />
          <path d="M24 82 C24 62 36 46 44 32" className={s.shine} />
          <ellipse cx="70" cy="97" rx="7" ry="3" transform="rotate(-42 70 97)" className={s.glint} />
        </g>
        <path d={DROP} className={s.edge} stroke={`url(#${id}g)`} />

        {pour > 0 && (
          <g key={`f${pour}`} style={{ '--fall': `${(share > 0 ? y : 116) + 8}px` } as React.CSSProperties}>
            <path d="M50 -22 C52 -17 55.5 -14 55.5 -10 A5.5 5.5 0 0 1 44.5 -10 C44.5 -14 48 -17 50 -22 Z" className={s.fall} fill="var(--accent-light)" />
          </g>
        )}
        {full && [[4, 34], [97, 30], [108, 66], [-8, 72], [50, -14], [16, 6], [86, 4]].map(([x, yy], i) => <circle key={i} cx={x} cy={yy} r={i % 2 ? 1.6 : 2.3} className={s.spark} style={{ animationDelay: `${1 + i * .07}s` }} />)}
      </svg>
    </div>
  );
}
