'use client';

/**
 * Packs fanned out like a hand of cards, for the Ripz and Challenges pages. Drag sideways, use the arrow
 * keys or tap a pack at the side to bring it to the front; tap the one in
 * front to pick it. The spin whirls the fan and picks where it lands.
 * Moved by writing styles straight to the packs; React re-renders only
 * when the front pack changes.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ringOffset } from '@/lib/freePlanPick';
import { buzz, type RipzAudio } from '@/components/ripz/ripzAudio';

/** Where a pack sits `d` places from the front. Used for the server's drawing too. */
export function pose(d: number): React.CSSProperties {
  const a = Math.abs(d);
  return {
    zIndex: 50 - Math.round(a * 8),
    opacity: Math.max(0, Math.min(1, (3.5 - a) * 2.5)),
    transform: `translate(calc(var(--g) * ${d.toFixed(3)}), calc(var(--w) * ${(a * a * 0.035).toFixed(4)})) rotate(${(d * 7).toFixed(2)}deg) scale(${(1 - a * 0.075).toFixed(3)})`,
  };
}

/** `n` packs, `start` in front. The one in front is handed to `onPick` when it is tapped or spun to. */
export function useFan(n: number, audio: RipzAudio, onPick: (i: number) => void, start = 0) {
  const at = useCallback((p: number) => ((Math.round(p) % n) + n) % n, [n]);
  const [front, setFront] = useState(start);
  const [spinning, setSpinning] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const pos = useRef(start), goal = useRef(start), raf = useRef(0), timer = useRef(0);
  const picked = useRef(onPick);
  useEffect(() => { picked.current = onPick; });
  useEffect(() => () => { cancelAnimationFrame(raf.current); clearTimeout(timer.current); }, []);

  const move = useCallback((p: number) => {
    const was = at(pos.current); pos.current = p;
    [...(box.current?.children ?? [])].forEach((el, i) => Object.assign((el as HTMLElement).style, pose(ringOffset(i, p, n, true))));
    const now = at(p);
    if (now === was) return false;
    setFront(now); return true;
  }, [at, n]);
  const run = useCallback((to: number, dur: number, power: number, tick: (k: number) => void, done?: () => void) => {
    cancelAnimationFrame(raf.current);
    goal.current = to;
    const from = pos.current, t0 = performance.now();
    const frame = (now: number) => {
      const k = Math.min(1, Math.max(0, now - t0) / dur);
      if (move(from + (to - from) * (1 - Math.pow(1 - k, power)))) tick(k);
      if (k < 1) raf.current = requestAnimationFrame(frame); else done?.();
    };
    raf.current = requestAnimationFrame(frame);
  }, [move]);
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Back from a pack: stand the fan as it was left.
  const place = useCallback(() => { move(Math.round(pos.current)); }, [move]);
  const settle = useCallback((to: number) => run(to, calm() ? 1 : 380, 3, () => { audio.tick(0.3); buzz(8); }), [run, audio]);
  const pick = () => { audio.unlock(); audio.tick(0.8); buzz(15); picked.current(at(goal.current)); };
  const turn = (by: number) => { if (!spinning) settle(Math.round(goal.current) + by); };
  /** Bring pack `i` round the short way. */
  const show = (i: number) => turn(Math.round(ringOffset(i, Math.round(goal.current), n, true)));
  /** A keyboard's or screen reader's press on pack `i`; a pointer is handled in `bind`. */
  const press = (i: number) => (e: React.MouseEvent) => { if (e.detail === 0) { if (i === at(goal.current)) pick(); else show(i); } };
  const spin = () => {
    if (spinning) return;
    audio.unlock(); setSpinning(true);
    // Three full rounds, then a random stop: every pack is equally likely.
    const to = Math.round(pos.current) + n * 3 + Math.floor(Math.random() * n);
    run(to, calm() ? 1 : 3600, 3.2, (k) => { audio.tick(0.25 + 0.5 * (1 - k)); buzz(6); }, () => {
      audio.sting(1); buzz([30, 40, 80]);
      timer.current = window.setTimeout(() => { setSpinning(false); picked.current(at(to)); }, 750);
    });
  };

  const drag = useRef<{ x: number; start: number; moved: number; hit: number } | null>(null);
  const bind = {
    ref: box,
    onPointerDown: (e: React.PointerEvent) => {
      if (spinning || e.button) return;
      const hit = (e.target as Element).closest('button');
      drag.current = { x: e.clientX, start: pos.current, moved: 0, hit: hit ? [...e.currentTarget.children].indexOf(hit) : -1 };
      e.currentTarget.setPointerCapture(e.pointerId);
      cancelAnimationFrame(raf.current);
      audio.unlock(); // Browsers only let sound start from a touch.
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = drag.current; if (!d) return;
      const dx = e.clientX - d.x; d.moved = Math.max(d.moved, Math.abs(dx));
      const step = (box.current?.querySelector('button')?.offsetWidth ?? 150) * 0.5;
      if (d.moved >= 8 && move(d.start - dx / step)) { audio.tick(0.3); buzz(8); }
    },
    onPointerUp: () => {
      const d = drag.current; if (!d) return;
      drag.current = null;
      if (d.moved >= 8 || d.hit < 0) { settle(Math.round(pos.current)); return; }
      const off = Math.round(ringOffset(d.hit, Math.round(d.start), n, true));
      if (off === 0) { goal.current = Math.round(d.start); pick(); } else settle(Math.round(d.start) + off);
    },
    // The browser took the gesture for scrolling: settle, never a tap.
    onPointerCancel: () => { if (drag.current) { drag.current = null; settle(Math.round(pos.current)); } },
    onKeyDown: (e: React.KeyboardEvent) => { const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (by) { e.preventDefault(); turn(by); } },
  };
  return { index: front, spinning, spin, pick, show, press, place, bind };
}
