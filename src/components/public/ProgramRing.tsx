'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { ringOffset, type PickCard, type PickTag } from '@/lib/freePlanPick';
import s from './swipe.module.css';

/**
 * The 3D ring of program posters, on the free week chooser and on /programs.
 *
 * It is moved by writing styles straight to the cards each frame; React only
 * re-renders when the front card changes. Every card is also a normal link to
 * that program's own page, so the page works before (or without) the script,
 * and a crawler finds every program.
 */

/** The light behind the ring, by kind of program. First match wins. */
const LIGHT: [PickTag, string, string][] = [
  ['women', '#d9489a', '#5a2bb0'], ['army', '#4f9a5a', '#1d4f6e'], ['muscle', '#e0342b', '#5b1a8a'],
  ['fat', '#ff6a1f', '#8a1f5c'], ['home', '#ff9d2e', '#7a3010'], ['beginner', '#ffb02e', '#a03a12'],
];
export const lightOf = (c: PickCard): [string, string] => {
  const l = LIGHT.find(([t]) => c.tags.includes(t));
  return l ? [l[1], l[2]] : ['#7d5cff', '#b8401c'];
};
const wrapsAt = (n: number) => n > 6;
const startAt = (n: number) => (wrapsAt(n) ? 0 : Math.floor((n - 1) / 2));

/** Where a card sits `d` places from the front. Widths in CSS units, so the server can draw it too. */
function cardStyle(d: number) {
  const a = Math.abs(d), side = Math.sign(d), near = Math.min(1, a), far = Math.max(0, a - 1);
  return {
    visibility: (a > 3.6 ? 'hidden' : 'visible') as 'hidden' | 'visible',
    zIndex: 50 - Math.round(a * 8),
    transform: `translateX(calc(var(--w) * ${(side * (near * 0.86 + far * 0.66)).toFixed(4)})) translateZ(${(-near * 90 - far * 70).toFixed(1)}px) rotateY(${(-side * near * 36).toFixed(2)}deg)`,
    filter: `brightness(${Math.max(0.2, 1 - near * 0.38 - far * 0.14).toFixed(3)})`,
    sheen: `${(50 - d * 55).toFixed(1)}%`,
  };
}

/** Turning a ring of `n` cards. Give a new `resetKey` whenever the set of cards changes. */
export function useRing(n: number, resetKey: string) {
  const wraps = wrapsAt(n);
  const [front, setFront] = useState(() => startAt(n));
  const ring = useRef<HTMLDivElement>(null);
  const pos = useRef(startAt(n));
  const goal = useRef(startAt(n));
  const raf = useRef(0);
  const calm = useRef(false);

  const draw = useCallback(() => {
    const els = ring.current?.children;
    if (!els) return;
    for (let i = 0; i < els.length; i++) {
      const st = cardStyle(ringOffset(i, pos.current, n, wraps));
      const el = els[i] as HTMLElement;
      el.style.visibility = st.visibility;
      el.style.zIndex = String(st.zIndex);
      el.style.transform = st.transform;
      el.style.filter = st.filter;
      el.style.setProperty('--s', st.sheen);
    }
    setFront(((Math.round(pos.current) % n) + n) % n);
  }, [n, wraps]);

  const stop = () => { cancelAnimationFrame(raf.current); raf.current = 0; };
  const turnTo = useCallback((to: number) => {
    goal.current = wraps ? to : Math.max(0, Math.min(n - 1, to));
    if (raf.current) return;
    const step = () => {
      const d = goal.current - pos.current;
      if (calm.current || Math.abs(d) < 0.002) { raf.current = 0; pos.current = goal.current; draw(); return; }
      pos.current += d * 0.14;
      draw();
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  }, [draw, n, wraps]);

  // First load and every filter change: the cards turn into place.
  useEffect(() => {
    calm.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const at = startAt(n);
    pos.current = calm.current ? at : at - (wraps ? 3 : Math.min(1, n - 1));
    draw();
    turnTo(at);
    return stop;
  }, [draw, turnTo, n, wraps, resetKey]);

  // Drag, swipe, trackpad.
  const moved = useRef(false);
  useEffect(() => {
    const el = ring.current;
    if (!el) return;
    let startX: number | null = null, startPos = 0, lastX = 0, lastT = 0, speed = 0, wheel = 0;
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      startX = lastX = e.clientX; startPos = pos.current; lastT = e.timeStamp; speed = 0; moved.current = false;
    };
    const move = (e: PointerEvent) => {
      if (startX === null) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 6) moved.current = true;
      if (!moved.current) return;
      speed = (e.clientX - lastX) / Math.max(1, e.timeStamp - lastT);
      lastX = e.clientX; lastT = e.timeStamp;
      stop();
      const width = (el.firstElementChild as HTMLElement | null)?.offsetWidth || 250;
      const p = startPos - dx / (width * 0.86);
      pos.current = wraps ? p : Math.max(-0.3, Math.min(n - 0.7, p));
      draw();
    };
    const up = () => {
      if (startX === null) return;
      startX = null;
      if (!moved.current) return;
      let to = Math.round(pos.current - speed * 0.9);
      if (to === Math.round(startPos) && Math.abs(pos.current - startPos) > 0.15) to += Math.sign(pos.current - startPos);
      turnTo(to);
    };
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      wheel += e.deltaX;
      if (Math.abs(wheel) > 70) { turnTo(Math.round(goal.current) + Math.sign(wheel)); wheel = 0; }
    };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', onWheel);
    };
    // `resetKey` too: each filter mounts a new ring, even when it holds as many cards.
  }, [draw, turnTo, n, wraps, resetKey]);

  const turn = (by: number) => turnTo(Math.round(goal.current) + by);
  return { ref: ring, front, wraps, moved, turn };
}

export function ProgramRing({ ring, cards, captions = false, onOpen }: {
  ring: ReturnType<typeof useRing>;
  cards: PickCard[];
  /** Print the short line and level on the card itself. */
  captions?: boolean;
  /** The front card was tapped. */
  onOpen: (card: PickCard) => void;
}) {
  const { front, wraps, moved, turn } = ring;
  const n = cards.length;
  return (
    <div
      ref={ring.ref} className={s.ring} tabIndex={0} role="group" aria-label="Programs. Use the left and right arrow keys."
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); turn(e.key === 'ArrowLeft' ? -1 : 1); }
        if (e.key === 'Enter' && e.target === e.currentTarget && cards[front]) { e.preventDefault(); onOpen(cards[front]); }
      }}
    >
      {cards.map((c, i) => {
        const { sheen, ...st } = cardStyle(ringOffset(i, startAt(n), n, wraps));
        return (
          <a
            key={c.id} href={c.href} draggable={false} tabIndex={-1} aria-label={`${c.name}. ${c.line}. ${c.meta}`}
            className={`${s.card} ${i === front ? s.front : ''}`}
            style={{ ...st, '--s': sheen, '--c': lightOf(c)[0] } as React.CSSProperties}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey) return;
              e.preventDefault();
              if (moved.current) { moved.current = false; return; }
              const d = Math.round(ringOffset(i, front, n, wraps));
              if (d === 0) onOpen(c); else turn(d);
            }}
          >
            <span className={s.face}>
              {c.imageUrl
                ? <Image src={c.imageUrl} alt="" fill sizes="(min-width: 800px) 410px, 320px" priority={i < 2} draggable={false} className={captions ? s.art : `${s.art} ${s.whole}`} />
                : <b className={s.noart}>{c.name}</b>}
              {captions && <span className={s.text}><b>{c.line}</b>{c.meta}</span>}
            </span>
          </a>
        );
      })}
    </div>
  );
}

/** Slow sparks behind the ring. Not drawn for people who ask for less motion. */
export function Embers() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current, x = cv?.getContext('2d');
    if (!cv || !x || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const size = () => { cv.width = cv.offsetWidth; cv.height = cv.offsetHeight; };
    size();
    const sparks = Array.from({ length: window.innerWidth < 800 ? 26 : 60 }, () => ({ x: Math.random(), y: Math.random(), r: 0.7 + Math.random() * 1.8, v: 0.024 + Math.random() * 0.066, p: Math.random() * 9 }));
    let last = 0;
    const tick = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      x.clearRect(0, 0, cv.width, cv.height);
      x.fillStyle = '#ffb45a';
      for (const e of sparks) {
        e.y -= e.v * dt;
        if (e.y < -0.02) { e.y = 1.02; e.x = Math.random(); }
        x.globalAlpha = Math.max(0, 0.75 * Math.min(1, e.y * 2) * (0.6 + 0.4 * Math.sin(t / 300 + e.p)));
        x.beginPath(); x.arc((e.x + Math.sin(t / 2600 + e.p) * 0.012) * cv.width, e.y * cv.height, e.r, 0, 7); x.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    window.addEventListener('resize', size);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); };
  }, []);
  return <canvas ref={ref} aria-hidden className={s.embers} />;
}

/**
 * Sparks thrown up from a fire below the screen: short hot streaks that rise,
 * swerve and burn out, with a small burst every second or so. Drawn behind
 * everything, and not at all for people who ask for less motion.
 */
export function FlyingSparks() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current, x = cv?.getContext('2d');
    if (!cv || !x || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0, w = 0, h = 0, last = 0, burst = 0;
    const size = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = cv.offsetWidth; h = cv.offsetHeight;
      cv.width = w * dpr; cv.height = h * dpr;
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.lineCap = 'round';
    };
    size();
    type Spark = { x: number; y: number; vx: number; vy: number; r: number; age: number; life: number; p: number };
    const sparks: Spark[] = [];
    const max = w < 800 ? 70 : 150;
    const add = (at: number, fast: number) => {
      if (sparks.length >= max) return;
      sparks.push({ x: at, y: h + 8, vx: (Math.random() - 0.5) * 150 * fast, vy: -(h * 0.2 + Math.random() * h * 0.32) * fast, r: 0.6 + Math.random() ** 2 * 1.9, age: 0, life: 1.6 + Math.random() * 2.6, p: Math.random() * 9 });
    };
    const step = (dt: number, t: number) => {
      if (Math.random() < dt * (w < 800 ? 14 : 32)) add(Math.random() * w, 1);
      burst -= dt;
      if (burst < 0) { burst = 0.7 + Math.random() * 1.3; const at = Math.random() * w; for (let i = 0; i < (w < 800 ? 6 : 11); i++) add(at, 1.25 + Math.random() * 0.4); }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const e = sparks[i];
        e.age += dt;
        if (e.age > e.life) { sparks.splice(i, 1); continue; }
        e.vx += Math.sin(t * 2.1 + e.p + e.y * 0.011) * 190 * dt;
        e.vx *= 1 - 0.5 * dt; e.vy *= 1 - 0.16 * dt;
        e.x += e.vx * dt; e.y += e.vy * dt;
      }
    };
    // Already burning when the page opens.
    for (let i = 0; i < 150; i++) step(1 / 40, i / 40);
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      step(dt, now / 1000);
      x.clearRect(0, 0, w, h);
      x.globalCompositeOperation = 'lighter';
      for (const e of sparks) {
        const k = e.age / e.life, a = Math.min(1, (1 - k) * 1.8) * (0.7 + 0.3 * Math.sin(now / 60 + e.p));
        const line = (width: number, alpha: number, color: string, len: number) => {
          x.globalAlpha = alpha; x.strokeStyle = color; x.lineWidth = width;
          x.beginPath(); x.moveTo(e.x, e.y); x.lineTo(e.x - e.vx * len, e.y - e.vy * len); x.stroke();
        };
        line(e.r * 5, a * 0.14, '#ff6a14', 0.035);
        line(e.r * 1.15, a, k < 0.35 ? '#ffe2a6' : k < 0.7 ? '#ffb04a' : '#ff7a26', 0.065);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    window.addEventListener('resize', size);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); };
  }, []);
  return <canvas ref={ref} aria-hidden className={s.embers} />;
}
