'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { waterLevelY, waterShare } from '@/lib/waterLevel';
import { createWater } from './waterGl';
import s from './nutrition.module.css';

const DROP = 'M50 4 C60 28 86 50 86 80 A36 36 0 0 1 14 80 C14 50 40 28 50 4 Z';
/** The surface sits below the glass when there is nothing in it. */
const EMPTY = 122;
const FALL = 0.5;
const levelFor = (share: number) => (share > 0 ? waterLevelY(share) : EMPTY);

/**
 * The glass droplet on the water card. It holds the day's water: empty at
 * nothing, half full at half the goal, full at the goal. When water is added a
 * drop falls in from above and lands with a splash, and the level rises after it.
 */
export function WaterDrop({ ml, goalMl, ready }: { ml: number; goalMl: number; ready: boolean }) {
  const id = useId().replace(/:/g, '');
  const host = useRef<HTMLDivElement>(null);
  const share = waterShare(ml, goalMl);
  const last = useRef<number | null>(null);
  const sim = useRef({ falling: [] as { at: number; to: number }[], target: EMPTY, level: EMPTY, speed: 0, slosh: 0, landed: -1e9, full: -1e9, wake: () => {} });
  const [pour, setPour] = useState(0);
  // Phones without WebGL, and until the first picture is up, get a plain drawing.
  const [live, setLive] = useState(false);

  useEffect(() => {
    if (!ready) { last.current = null; return; }
    const w = sim.current, before = last.current;
    last.current = ml;
    // The first reading of a day is not a pour, and neither is a removal.
    if (before === null || ml <= before) {
      w.falling = []; w.target = levelFor(share);
    } else {
      const due = w.falling[w.falling.length - 1]?.at ?? -1e9;
      w.falling.push({ at: Math.max(performance.now() / 1000, due + 0.12), to: levelFor(share) });
      if (before < goalMl && ml >= goalMl) w.full = performance.now() / 1000 + FALL + 0.5;
      setPour((n) => n + 1);
    }
    w.wake();
  }, [ml, goalMl, ready, share]);

  useEffect(() => {
    const box = host.current;
    if (!box) return;
    // A canvas of its own for every start: one whose WebGL was handed back
    // can never draw again.
    const el = document.createElement('canvas');
    el.className = s.dropGl;
    box.appendChild(el);
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(el.clientWidth * dpr));
    el.width = width; el.height = Math.round(width * 1.125);
    const water = createWater(el);
    if (!water) { el.remove(); return; }
    const w = sim.current;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    let accent: [number, number, number] = [1, 0.65, 0.14], light = false;
    const readTheme = () => {
      const rgb = getComputedStyle(document.documentElement).getPropertyValue('--accent-rgb').trim().split(/\s+/).map(Number);
      if (rgb.length === 3 && rgb.every(Number.isFinite)) accent = [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255];
      light = document.documentElement.classList.contains('light');
    };
    readTheme();

    let raf = 0, prev = 0, seen = true;
    const frame = (ms: number) => {
      raf = 0;
      const now = performance.now() / 1000, dt = Math.min(0.05, Math.max(0.001, (ms - prev) / 1000));
      prev = ms;
      if (still.matches) {
        for (const d of w.falling) w.target = d.to;
        w.falling = []; w.level = w.target; w.speed = 0; w.slosh = 0;
      }
      const drops: number[] = [];
      while (w.falling.length && now - w.falling[0].at >= FALL) {
        w.target = w.falling.shift()!.to; w.landed = now; w.slosh = 1;
      }
      for (const d of w.falling) {
        const k = (now - d.at) / FALL;
        if (k >= 0) drops.push(-16 + (Math.min(w.level, 112) + 16) * k * k);
      }
      // A soft spring, so the surface rises a touch past its mark and settles.
      w.speed += ((w.target - w.level) * 30 - w.speed * 8.5) * dt;
      w.level = Math.max(4, Math.min(EMPTY, w.level + w.speed * dt));
      w.slosh *= Math.exp(-dt * 1.5);
      const since = now - w.landed, lit = now - w.full;
      water.draw({
        time: still.matches ? 4 : now % 600, level: w.level, slosh: w.slosh, tilt: w.slosh * Math.sin(now * 5.2) * 0.8,
        since: since < 4 ? since : -1, glow: lit > 0 && lit < 2.4 ? Math.sin((lit / 2.4) * Math.PI) : 0, light, accent, drops,
      });
      if (seen && !still.matches) raf = requestAnimationFrame(frame);
    };
    w.wake = () => { if (!raf && seen) raf = requestAnimationFrame(frame); };
    w.wake(); setLive(true);

    // Nothing is drawn while the card is off the screen.
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; w.wake(); });
    io.observe(el);
    const themes = new MutationObserver(() => { readTheme(); w.wake(); });
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    const lost = (e: Event) => { e.preventDefault(); cancelAnimationFrame(raf); w.wake = () => {}; seen = false; el.style.display = 'none'; setLive(false); };
    el.addEventListener('webglcontextlost', lost);
    return () => {
      el.removeEventListener('webglcontextlost', lost);
      io.disconnect(); themes.disconnect(); cancelAnimationFrame(raf); w.wake = () => {};
      water.dispose(); el.remove(); setLive(false);
    };
  }, []);

  return (
    <div className={s.dropBox} role="img" aria-label={`${Math.round(share * 100)}% of your water goal`}>
      <svg viewBox="-30 -26 160 180" className={s.dropSvg} aria-hidden>
        <defs>
          <clipPath id={`${id}c`}><path d={DROP} /></clipPath>
          <radialGradient id={`${id}f`}><stop offset="0" stopColor="var(--accent)" stopOpacity=".5" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" /></radialGradient>
        </defs>
        {/* The pool it stands on */}
        <ellipse cx="50" cy="124" rx="78" ry="21" fill={`url(#${id}f)`} />
        {[30, 47, 64, 78].map((r, i) => <ellipse key={r} cx="50" cy="124" rx={r} ry={r * .25} className={s.ring} style={{ opacity: .85 - i * .2 }} />)}
        {pour > 0 && [0, 1].map((i) => <ellipse key={`${pour}-${i}`} cx="50" cy="124" rx="78" ry="19.5" className={s.ripple} style={{ animationDelay: `${FALL + i * .22}s` }} />)}
        {!live && (
          <>
            <rect x="10" y={levelFor(share)} width="80" height="120" clipPath={`url(#${id}c)`} className={s.plainWater} />
            <path d={DROP} className={s.plainGlass} />
          </>
        )}
      </svg>
      <div ref={host} data-water={live ? 'live' : 'plain'} aria-hidden />
    </div>
  );
}
