'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { programLight, ringOffset, type PickCard } from '@/lib/freePlanPick';
import s from './swipe.module.css';

/**
 * The 3D ring of program posters, on the free week chooser and on /programs.
 *
 * It is moved by writing styles straight to the cards each frame; React only
 * re-renders when the front card changes. Every card is also a normal link to
 * that program's own page, so the page works before (or without) the script,
 * and a crawler finds every program.
 */

export const lightOf = (c: PickCard) => programLight(c.tags);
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

export interface RingOptions {
  /** Turn endlessly, whatever the number of cards. */
  wraps?: boolean;
  /** The card in front at first. */
  start?: number;
  /** Another way to place a card `d` places from the front. Keep it outside the component. */
  pose?: (d: number) => { visibility: string; zIndex: number; transform: string; filter: string; opacity?: number };
  /** A swipe, arrow or tap sent the ring to this card. */
  onTurn?: (front: number) => void;
}

/** Turning a ring of `n` cards. Give a new `resetKey` whenever the set of cards changes. */
export function useRing(n: number, resetKey: string, { wraps = wrapsAt(n), start = startAt(n), pose, onTurn }: RingOptions = {}) {
  const told = useRef(onTurn);
  useEffect(() => { told.current = onTurn; });
  const [front, setFront] = useState(start);
  const ring = useRef<HTMLDivElement>(null);
  const pos = useRef(start);
  const goal = useRef(start);
  const raf = useRef(0);
  const calm = useRef(false);

  const draw = useCallback(() => {
    const els = ring.current?.children;
    if (!els) return;
    for (let i = 0; i < els.length; i++) {
      const d = ringOffset(i, pos.current, n, wraps);
      const st = pose ? { sheen: '', opacity: undefined, ...pose(d) } : { opacity: undefined, ...cardStyle(d) };
      const el = els[i] as HTMLElement;
      el.style.visibility = st.visibility;
      el.style.zIndex = String(st.zIndex);
      el.style.transform = st.transform;
      el.style.filter = st.filter;
      if (st.opacity !== undefined) el.style.opacity = String(st.opacity);
      if (st.sheen) el.style.setProperty('--s', st.sheen);
    }
    setFront(((Math.round(pos.current) % n) + n) % n);
  }, [n, wraps, pose]);

  const stop = () => { cancelAnimationFrame(raf.current); raf.current = 0; };
  const turnTo = useCallback((to: number) => {
    goal.current = wraps ? to : Math.max(0, Math.min(n - 1, to));
    told.current?.(((goal.current % n) + n) % n);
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
    const at = start;
    pos.current = calm.current ? at : at - (wraps && n > 6 ? 3 : Math.min(1, n - 1));
    draw();
    turnTo(at);
    return stop;
  }, [draw, turnTo, n, wraps, start, resetKey]);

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
      let to = Math.round(pos.current - (n > 6 ? speed * 0.9 : Math.max(-0.5, Math.min(0.5, speed * 0.9))));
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
