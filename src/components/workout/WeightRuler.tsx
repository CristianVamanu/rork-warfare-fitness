'use client';

import { useCallback, useEffect, useRef } from 'react';
import { haptic } from '@/lib/haptics';
import { clamp, crossed, GLIDE, restingTick, tidy } from './ruler';

interface Props {
  value: number;
  step: number;
  max: number;
  /** Distance between the tall numbered ticks. */
  major: number;
  unit: string;
  /** Every tick that passes under the needle. */
  onRoll: (v: number) => void;
  /** The value it is going to land on, known the moment the finger lets go. */
  onSettle: (v: number) => void;
  /** The ruler has stopped. */
  onRest: () => void;
}

const GAP = 14; // pixels between steps

/**
 * A ruler that slides under a fixed needle. It rolls on after a flick, always
 * lands on a tick, and slides to a new value when one is set from outside.
 * All colours come from the theme, read again whenever the theme changes.
 */
export function WeightRuler({ value, step, max, major, unit, onRoll, onSettle, onRest }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ at: value, to: value, drag: false, quiet: false, raf: 0, last: 0, ease: 0.07, x: 0, trail: [] as [number, number][] });
  const props = useRef({ step, max, major, onRoll, onSettle, onRest });
  props.current = { step, max, major, onRoll, onSettle, onRest };

  const draw = useCallback(() => {
    const el = canvas.current; const ctx = el?.getContext('2d');
    if (!el || !ctx || !el.clientWidth) return;
    const { step, max, major } = props.current;
    const [w, h, dpr] = [el.clientWidth, el.clientHeight, Math.min(3, window.devicePixelRatio || 1)];
    if (el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr)) { el.width = Math.round(w * dpr); el.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const css = getComputedStyle(el);
    const [ink, accent] = [css.color, css.getPropertyValue('--accent').trim()];
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.lineCap = 'round';
    // Two fine marks to every step, like a real ruler. Only whole steps can be landed on.
    const mid = (live.current.at / step) * 2;
    const reach = Math.ceil(w / GAP) + 2;
    for (let i = Math.max(0, Math.floor(mid - reach)); i <= Math.min(Math.floor(max / step) * 2, mid + reach); i++) {
      const x = w / 2 + ((i - mid) * GAP) / 2;
      const v = tidy((i * step) / 2);
      const on = (every: number) => Math.abs(v / every - Math.round(v / every)) < 1e-6;
      const [big, half] = [on(major), on(major / 2)];
      const near = i % 2 ? 0 : clamp(1 - Math.abs(i - mid) / 2, 0, 1); // 1 right under the needle
      ctx.strokeStyle = accent;
      ctx.globalAlpha = Math.max(big ? 0.95 : half ? 0.7 : 0.45, near);
      ctx.lineWidth = (big ? 1.75 : 1.25) + near;
      ctx.beginPath(); ctx.moveTo(x, 1); ctx.lineTo(x, h * (big ? 0.42 : half ? 0.34 : 0.27) + near * 3); ctx.stroke();
      if (big) {
        // The needle covers this spot, and the big number already says it.
        ctx.globalAlpha = 0.95 * clamp(Math.abs(i - mid) / 2 - 0.4, 0, 1); ctx.fillStyle = ink;
        ctx.font = `500 13px ${css.fontFamily}`;
        ctx.fillText(String(v), x, h * 0.78);
      }
    }
    ctx.globalAlpha = 1;
  }, []);

  /** Move, and buzz for whatever went past the needle. */
  const moveTo = useCallback((at: number) => {
    const s = live.current; const { step, major, onRoll } = props.current;
    const hit = crossed(s.at, at, step, major);
    s.at = at;
    if (hit !== 'none' && !s.quiet) { haptic(hit === 'major' ? 'medium' : 'light'); onRoll(tidy(Math.round(at / step) * step)); }
    draw();
  }, [draw]);

  const run = useCallback(() => {
    const s = live.current;
    cancelAnimationFrame(s.raf); s.last = 0;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tick = (now: number) => {
      const dt = s.last ? Math.min(0.05, (now - s.last) / 1000) : 1 / 60;
      s.last = now;
      const left = s.to - s.at;
      if (calm || Math.abs(left) < props.current.step * 0.02) { moveTo(s.to); s.raf = 0; props.current.onRest(); return; }
      moveTo(s.at + left * (1 - Math.exp(-dt / s.ease)));
      s.raf = requestAnimationFrame(tick);
    };
    s.raf = requestAnimationFrame(tick);
  }, [moveTo]);

  // A new value from the buttons, the keypad or a suggestion: slide to it. The
  // number is already right and the button already buzzed, so only the ruler moves.
  useEffect(() => {
    const s = live.current;
    if (s.drag || Math.abs(s.to - value) < 1e-6) return;
    s.to = value; s.ease = 0.07; s.quiet = true; run();
  }, [value, run]);

  useEffect(() => {
    const s = live.current;
    draw();
    const size = new ResizeObserver(draw); if (canvas.current) size.observe(canvas.current);
    const theme = new MutationObserver(draw);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    return () => { size.disconnect(); theme.disconnect(); cancelAnimationFrame(s.raf); };
  }, [draw]);

  const settle = (v: number, ease: number) => { const s = live.current; s.to = v; s.ease = ease; s.quiet = false; props.current.onSettle(v); run(); };

  const lift = (e: React.PointerEvent) => {
    const s = live.current; if (!s.drag) return;
    s.drag = false;
    const [t0, x0] = s.trail[0] ?? [e.timeStamp, s.x];
    const [t1, x1] = s.trail[s.trail.length - 1] ?? [e.timeStamp, s.x];
    // No speed if the finger had already stopped before it let go.
    const speed = t1 - t0 > 8 && e.timeStamp - t1 < 60 ? (-(x1 - x0) / (t1 - t0)) * 1000 / GAP * step : 0;
    settle(restingTick(s.at, speed, step, max), Math.abs(speed) > step * 4 ? GLIDE : 0.07);
  };

  return (
    <div className="sl-ruler">
      <canvas
        ref={canvas}
        role="slider"
        tabIndex={0}
        aria-label="Weight"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={`${value} ${unit}`}
        onPointerDown={(e) => {
          const s = live.current;
          cancelAnimationFrame(s.raf); e.currentTarget.setPointerCapture(e.pointerId);
          s.drag = true; s.quiet = false; s.x = e.clientX; s.trail = [[e.timeStamp, e.clientX]];
        }}
        onPointerMove={(e) => {
          const s = live.current; if (!s.drag) return;
          moveTo(clamp(s.at - ((e.clientX - s.x) / GAP) * step, 0, max));
          s.x = e.clientX;
          s.trail = [...s.trail, [e.timeStamp, e.clientX] as [number, number]].filter(([t]) => e.timeStamp - t < 90);
        }}
        onPointerUp={lift}
        onPointerCancel={lift}
        onKeyDown={(e) => {
          const by = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step, PageUp: major, PageDown: -major }[e.key];
          if (!by) return;
          e.preventDefault(); settle(tidy(clamp(live.current.to + by, 0, max)), 0.07);
        }}
      />
      <i aria-hidden className="sl-needle" />
    </div>
  );
}
