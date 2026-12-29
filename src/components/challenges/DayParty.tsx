'use client';

/**
 * The moment a pack is done: sparks, the tick, the day, what was done and
 * how far along the run is. Bigger when it was the last day. Stays until
 * the member closes it, so nobody misses it while getting off the floor.
 */
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Check, Send, Trophy } from 'lucide-react';
import { lockScroll } from '@/lib/scrollLock';
import { beepCheer } from '@/lib/countdownBeep';
import type { LevelTier } from '@/lib/challengeDaily';
import { TierBadge } from './TierBadge';
import s from './play.module.css';

export interface Party {
  /** "45 sec plank" */
  what: string;
  day: number; total: number; daysDone: number;
  /** Packs still to do today; 0 when the day is complete. */
  packsLeft: number;
  finished: boolean; xp: number; tier?: LevelTier | null;
}

/** Sparks from the middle of the screen in the theme's own colours. Ends by itself. */
function sparks(cv: HTMLCanvasElement, bursts: number): () => void {
  const g = cv.getContext('2d'); if (!g) return () => {};
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr;
  const css = getComputedStyle(document.documentElement), v = (n: string, d: string) => css.getPropertyValue(n).trim() || d;
  const colours = [v('--accent', '#F5A623'), v('--accent-light', '#FFD27A'), v('--accent-deep', '#B86A08'), v('--foreground', '#fff')];
  const bits = Array.from({ length: bursts * 70 }, (_, i) => {
    const a = Math.random() * Math.PI * 2, speed = 160 + Math.random() * 520;
    return { at: Math.floor(i / 70) * 0.45, x: W / 2, y: H * 0.36, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 220, w: 4 + Math.random() * 6, h: 7 + Math.random() * 9, r: Math.random() * 6, vr: (Math.random() - 0.5) * 14, c: colours[i % 4], life: 1.5 + Math.random() * 1.2 };
  });
  let id = 0, last = performance.now(), time = 0;
  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); let alive = false;
    for (const b of bits) {
      const age = time - b.at; if (age > b.life) continue; alive = true; if (age < 0) continue;
      b.vx *= 1 - 1.6 * dt; b.vy = b.vy * (1 - 1.2 * dt) + 620 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt;
      g.save(); g.globalAlpha = Math.min(1, (b.life - age) * 2); g.translate(b.x, b.y); g.rotate(b.r); g.scale(1, Math.cos(b.r * 1.7)); g.fillStyle = b.c; g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); g.restore();
    }
    if (alive) id = requestAnimationFrame(frame);
  };
  id = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(id);
}

export function DayParty({ party: p, title, onClose, onShare }: { party: Party; title: string; onClose: () => void; onShare?: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null), main = useRef<HTMLButtonElement>(null);
  const dayDone = p.packsLeft === 0, close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const unlock = lockScroll();
    main.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    document.addEventListener('keydown', key);
    // After the timer's own finishing tones.
    const t = setTimeout(() => { if (dayDone) beepCheer(); try { navigator.vibrate?.([60, 40, 60, 40, 160]); } catch { /* not supported */ } }, 350);
    const stop = cv.current && !matchMedia('(prefers-reduced-motion: reduce)').matches ? sparks(cv.current, p.finished ? 4 : dayDone ? 2 : 1) : undefined;
    return () => { unlock(); document.removeEventListener('keydown', key); clearTimeout(t); stop?.(); };
  }, [dayDone, p.finished]);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={p.finished ? 'Challenge complete' : dayDone ? `Day ${p.day} done` : 'Pack done'} className={`${s.screen} ${s.party}`}>
      <canvas ref={cv} aria-hidden className={s.sparks} />
      <div className={s.medal}><i /><i /><span>{p.finished ? <Trophy strokeWidth={2.2} aria-hidden /> : <Check strokeWidth={3.2} aria-hidden />}</span></div>
      <p className={`${s.kicker} ${s.up}`}>{title}</p>
      <h2 className={`${s.huge} ${s.up}`}>{p.finished ? 'Challenge complete' : dayDone ? `Day ${p.day} done` : 'Pack done'}</h2>
      <p className={`${s.what} ${s.up}`}>{p.what}</p>
      {p.finished && (p.xp > 0 || p.tier) && <div className={`${s.prize} ${s.up}`}>{p.xp > 0 && <b>+{p.xp} XP</b>}{p.tier && <TierBadge tier={p.tier} size="lg" />}</div>}
      <div className={`${s.run} ${s.up}`}>
        <div><i style={{ ['--to' as string]: `${(p.daysDone / p.total) * 100}%` }} /></div>
        <p>{!dayDone ? `${p.packsLeft} more ${p.packsLeft === 1 ? 'pack' : 'packs'} to finish day ${p.day}` : p.finished ? `${p.daysDone} of ${p.total} days done` : `${p.daysDone} of ${p.total} days done. Day ${p.day + 1} opens tomorrow.`}</p>
      </div>
      <div className={`${s.actions} ${s.up}`}>
        {dayDone && onShare && <button type="button" className={s.quiet} onClick={onShare}><Send aria-hidden /> Post it</button>}
        <button ref={main} type="button" className={s.main} onClick={onClose}>{dayDone ? 'Done' : 'Next pack'}</button>
      </div>
    </div>, document.body);
}
