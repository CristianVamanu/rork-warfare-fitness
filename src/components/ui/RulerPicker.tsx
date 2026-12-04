'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { Minus, Plus } from 'lucide-react';

const TICK = 10; // px between marks

/**
 * A number picked by sliding a ruler under a fixed needle: age, height,
 * weight. The big figure above is the value under the needle.
 *
 * It is a native horizontal scroller with snap points, not a drag handler:
 * the phone's own momentum and rubber-banding do the work, it cannot fight
 * the page scroll, and it behaves the same in Safari, Chrome and both apps'
 * web views. The − and + buttons step one mark for exactness and for anyone
 * not using touch; arrow keys do the same.
 */
export function RulerPicker({ value, min, max, step = 1, onChange, format, unit, label, major = 10, testId }: {
  /** The current value, or null before one is chosen (the ruler then sits on `initial`). */
  value: number | null;
  min: number; max: number; step?: number;
  onChange: (v: number) => void;
  /** How the value reads above the ruler (default: the number itself). */
  format?: (v: number) => string;
  unit?: string;
  label: string;
  /** A taller mark every this many steps. */
  major?: number;
  testId?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const count = Math.round((max - min) / step) + 1;
  const clampIdx = (i: number) => Math.max(0, Math.min(count - 1, i));
  const idxOf = (v: number) => clampIdx(Math.round((v - min) / step));
  const valueAt = (i: number) => Math.round((min + i * step) * 100) / 100;
  const idx = value === null ? 0 : idxOf(value);
  // The value this component last reported, so a scroll it caused itself is not reported twice.
  const last = useRef<number | null>(value);
  const settling = useRef(false);

  // Put the needle on the value when it is set from outside (first paint, a unit switch).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || value === null) return;
    const want = idxOf(value) * TICK;
    if (Math.abs(el.scrollLeft - want) > TICK / 2) {
      settling.current = true;
      el.scrollLeft = want;
      requestAnimationFrame(() => { settling.current = false; });
    }
    last.current = value;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, min, max, step]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => {
      if (settling.current) return;
      const v = valueAt(clampIdx(Math.round(el.scrollLeft / TICK)));
      if (v !== last.current) { last.current = v; onChange(v); }
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [min, max, step, onChange]);

  const nudge = (d: number) => {
    const next = valueAt(clampIdx(idx + d));
    last.current = next;
    onChange(next);
  };
  const shown = value === null ? '–' : (format ? format(value) : String(value));

  return (
    <div>
      <div className="flex items-end justify-center gap-3">
        <button type="button" onClick={() => nudge(-1)} aria-label={`${label}: one less`} className="w-10 h-10 rounded-full border border-white/15 text-text-secondary flex items-center justify-center active:scale-95 flex-shrink-0 mb-1"><Minus className="w-4 h-4" /></button>
        <p className="min-w-[8.5rem] text-center leading-none" aria-hidden>
          <span className="text-[44px] font-black text-white tabular-nums tracking-tight">{shown}</span>
          {unit && <span className="text-lg font-bold text-text-secondary ml-1.5">{unit}</span>}
        </p>
        <button type="button" onClick={() => nudge(1)} aria-label={`${label}: one more`} className="w-10 h-10 rounded-full border border-white/15 text-text-secondary flex items-center justify-center active:scale-95 flex-shrink-0 mb-1"><Plus className="w-4 h-4" /></button>
      </div>
      <div className="relative mt-3 h-14 select-none">
        <div
          ref={ref}
          data-testid={testId}
          role="slider" tabIndex={0} aria-label={label}
          aria-valuemin={min} aria-valuemax={max} aria-valuenow={value ?? undefined} aria-valuetext={value === null ? undefined : `${shown}${unit ? ` ${unit}` : ''}`}
          onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); nudge(-1); } if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); nudge(1); } }}
          className="no-scrollbar absolute inset-0 overflow-x-auto overflow-y-hidden overscroll-x-contain focus:outline-none"
          style={{ scrollSnapType: 'x mandatory', WebkitOverflowScrolling: 'touch', maskImage: 'linear-gradient(to right, transparent, #000 18%, #000 82%, transparent)', WebkitMaskImage: 'linear-gradient(to right, transparent, #000 18%, #000 82%, transparent)' }}
        >
          {/* Half a screen of padding each side, so the first and last marks can reach the needle. */}
          <div className="flex items-start h-full" style={{ width: 'max-content', paddingLeft: 'calc(50% - 0.5px)', paddingRight: 'calc(50% - 0.5px)' }}>
            {Array.from({ length: count }, (_, i) => (
              <span key={i} style={{ width: TICK, scrollSnapAlign: 'center', marginLeft: i === 0 ? -TICK / 2 : 0, marginRight: i === count - 1 ? -TICK / 2 : 0 }} className="flex-shrink-0 flex justify-center">
                <span className={`w-px rounded-full ${i % major === 0 ? 'h-9 bg-white/55' : i % (major / 2) === 0 ? 'h-6 bg-white/35' : 'h-4 bg-white/20'}`} />
              </span>
            ))}
          </div>
        </div>
        {/* The needle. */}
        <span aria-hidden className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 w-[3px] h-12 rounded-full bg-accent shadow-glow-sm" />
      </div>
    </div>
  );
}
