'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
export function RulerPicker({ value, min, max, step = 1, onChange, format, unit, label, major = 10, testId, tickLabel }: {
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
  /** The figure printed over each tall mark (default: the value). */
  tickLabel?: (v: number) => string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const count = Math.round((max - min) / step) + 1;
  const clampIdx = (i: number) => Math.max(0, Math.min(count - 1, i));
  const idxOf = (v: number) => clampIdx(Math.round((v - min) / step));
  const valueAt = (i: number) => Math.round((min + i * step) * 100) / 100;
  // The figure on screen follows the ruler mark by mark from state held
  // HERE. The page that owns the answer is told once the ruler comes to rest:
  // telling it on every mark re-rendered the whole quiz, and rewrote the saved
  // draft, dozens of times a second, which is what made sliding feel heavy.
  const [live, setLive] = useState<number | null>(value);
  useEffect(() => { setLive(value); }, [value]);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const report = useRef(onChange);
  report.current = onChange;
  const flush = () => {
    if (pending.current === null) return;
    clearTimeout(pending.current); pending.current = null;
    if (last.current !== null) report.current(last.current);
  };
  // Leaving the screen with the ruler still moving must not lose the value.
  useEffect(() => () => flush(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const idx = live === null ? 0 : idxOf(live);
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
      if (v !== last.current) {
        last.current = v; setLive(v);
        if (pending.current !== null) clearTimeout(pending.current);
        pending.current = setTimeout(() => { pending.current = null; report.current(v); }, 140);
      }
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [min, max, step]);

  const nudge = (d: number) => {
    const next = valueAt(clampIdx(idx + d));
    if (pending.current !== null) { clearTimeout(pending.current); pending.current = null; }
    last.current = next; setLive(next);
    onChange(next);
  };
  // Tall marks fall on round values (20, 30, 40…), whatever the ruler starts
  // on: an age ruler starting at 13 was labelled 13, 23, 33.
  const unitsIn = (i: number) => Math.round(valueAt(i) / step);
  const tall = (i: number) => unitsIn(i) % major === 0;
  const mid = (i: number) => unitsIn(i) % (major / 2) === 0;
  const shown = live === null ? '–' : (format ? format(live) : String(live));

  return (
    <div>
      {/* The figure, with a step either side for the exact number. */}
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={() => nudge(-1)} aria-label={`${label}: one less`} className="w-11 h-11 rounded-full bg-white/[0.06] border border-white/10 text-white/80 flex items-center justify-center active:scale-95 flex-shrink-0"><Minus className="w-4 h-4" /></button>
        <p className="text-center leading-none whitespace-nowrap" aria-hidden>
          <span className="text-[64px] font-extrabold text-white tabular-nums tracking-tight">{shown}</span>
          {unit && <span className="text-[22px] font-semibold text-text-secondary ml-2">{unit}</span>}
        </p>
        <button type="button" onClick={() => nudge(1)} aria-label={`${label}: one more`} className="w-11 h-11 rounded-full bg-white/[0.06] border border-white/10 text-white/80 flex items-center justify-center active:scale-95 flex-shrink-0"><Plus className="w-4 h-4" /></button>
      </div>
      {/* The ruler runs edge to edge of the screen, under a fixed needle. */}
      <div className="relative mt-6 h-[78px] -mx-5 select-none">
        <div
          ref={ref}
          data-testid={testId}
          role="slider" tabIndex={0} aria-label={label}
          aria-valuemin={min} aria-valuemax={max} aria-valuenow={live ?? undefined} aria-valuetext={live === null ? undefined : `${shown}${unit ? ` ${unit}` : ''}`}
          onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); nudge(-1); } if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); nudge(1); } }}
          className="no-scrollbar absolute inset-0 overflow-x-auto overflow-y-hidden overscroll-x-contain focus:outline-none"
          style={{ scrollSnapType: 'x mandatory', WebkitOverflowScrolling: 'touch', maskImage: 'linear-gradient(to right, transparent, #000 12%, #000 88%, transparent)', WebkitMaskImage: 'linear-gradient(to right, transparent, #000 12%, #000 88%, transparent)' }}
        >
          {/* Half a screen of padding each side, so the first and last marks can reach the needle. */}
          <div className="flex items-start h-full" style={{ width: 'max-content', paddingLeft: 'calc(50% - 0.5px)', paddingRight: 'calc(50% - 0.5px)' }}>
            {Array.from({ length: count }, (_, i) => (
              <span key={i} style={{ width: TICK, scrollSnapAlign: 'center', marginLeft: i === 0 ? -TICK / 2 : 0, marginRight: i === count - 1 ? -TICK / 2 : 0 }} className="relative flex-shrink-0 h-full flex justify-center items-start pt-[6px]">
                <span className={`w-px rounded-full ${tall(i) ? 'h-8 onb-tick-3' : mid(i) ? 'h-6 onb-tick-2' : 'h-4 onb-tick-1'}`} />
                {tall(i) && (
                  <span className="absolute bottom-0 left-1/2 -translate-x-1/2 text-[13px] font-medium text-text-secondary tabular-nums whitespace-nowrap">{(tickLabel ?? String)(valueAt(i))}</span>
                )}
              </span>
            ))}
          </div>
        </div>
        {/* The needle. */}
        <span aria-hidden className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 w-[3px] h-[46px] rounded-full bg-accent" />
      </div>
    </div>
  );
}
