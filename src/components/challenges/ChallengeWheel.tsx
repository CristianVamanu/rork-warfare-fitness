'use client';

/**
 * The pack wheel, for any set of packs: challenges on the Challenges page,
 * or the day's packs inside a daily challenge. Same ring as the Ripz
 * wheel: drag sideways or use the arrows, it settles with one pack facing
 * you, tap it to pick, or spin and let luck decide. With one pack there is
 * nothing to turn, so it simply stands there.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Dices, ChevronLeft, ChevronRight } from 'lucide-react';
import { PACK_COLORS, type PackPrint } from '@/lib/challengePack';
import { RipzAudio, buzz } from '@/components/ripz/ripzAudio';
import { PrintedPack } from './PrintedPack';

export interface WheelItem { key: string; print: PackPrint; label: string; done?: boolean }

export function ChallengeWheel({ items, onPick, pickLabel, spinLabel = 'Spin for a random pack', hint = 'Swipe to choose · or spin and let luck decide', onFront }: {
  items: WheelItem[];
  onPick: (item: WheelItem) => void;
  /** Button text for the pack in front. */
  pickLabel: (item: WheelItem) => string;
  spinLabel?: string | null;
  hint?: string | null;
  onFront?: (item: WheelItem) => void;
}) {
  const audio = useMemo(() => new RipzAudio(), []);
  const n = items.length;
  // A ring needs enough packs to close: fewer than five are repeated round it.
  const slots = useMemo(() => {
    if (n <= 1) return items;
    const shown = items.slice(0, 12);
    const reps = shown.length >= 5 ? 1 : Math.ceil(6 / shown.length);
    return Array.from({ length: shown.length * reps }, (_, i) => shown[i % shown.length]);
  }, [items, n]);
  const N = slots.length || 1;
  const STEP = 360 / N;
  const RADIUS = Math.max(190, N * 31);

  const [angle, setAngle] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const drag = useRef<{ x: number; start: number; moved: number; lastIdx: number } | null>(null);
  const raf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const idxAt = (a: number) => ((Math.round(-a / STEP) % N) + N) % N;
  const front = slots[idxAt(angle)];
  const frontKey = front?.key;
  useEffect(() => { if (front && onFront) onFront(front); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [frontKey]);
  if (!front) return null;
  const color = PACK_COLORS[front.print.color][1];

  function pick(item: WheelItem) { audio.unlock(); audio.tick(0.8); buzz(15); onPick(item); }
  function turn(by: number) { if (spinning) return; audio.unlock(); setAngle((a) => Math.round(a / STEP) * STEP + by * STEP); audio.tick(0.3); buzz(8); }
  function spin() {
    if (spinning || n <= 1) return;
    audio.unlock(); setSpinning(true); setDragging(true);
    const from = Math.round(angle / STEP) * STEP;
    const steps = N * 3 + Math.floor(Math.random() * N);
    const to = from - steps * STEP, dur = 3200, t0 = performance.now();
    let last = idxAt(from);
    const frame = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      const a = from + (to - from) * (1 - Math.pow(1 - k, 3.2));
      setAngle(a);
      const i = idxAt(a);
      if (i !== last) { last = i; audio.tick(0.25 + 0.5 * (1 - k)); buzz(6); }
      if (k < 1) { raf.current = requestAnimationFrame(frame); return; }
      setAngle(to); setDragging(false);
      audio.sting(1); buzz([30, 40, 80]);
      window.setTimeout(() => { setSpinning(false); onPick(slots[idxAt(to)]); }, 650);
    };
    raf.current = requestAnimationFrame(frame);
  }
  function down(e: React.PointerEvent) {
    if (spinning) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, start: angle, moved: 0, lastIdx: idxAt(angle) };
    setDragging(true); audio.unlock();
  }
  function move(e: React.PointerEvent) {
    const d = drag.current; if (!d) return;
    const dx = e.clientX - d.x; d.moved = Math.max(d.moved, Math.abs(dx));
    if (n <= 1) return;
    const a = d.start + dx * 0.45; setAngle(a);
    const i = idxAt(a); if (i !== d.lastIdx) { d.lastIdx = i; audio.tick(0.3); buzz(8); }
  }
  function up() {
    const d = drag.current; if (!d) return;
    drag.current = null; setDragging(false);
    if (d.moved < 8) { pick(slots[idxAt(angle)]); return; }
    setAngle((a) => Math.round(a / STEP) * STEP);
  }
  function cancel() {
    if (!drag.current) return;
    drag.current = null; setDragging(false);
    setAngle((a) => Math.round(a / STEP) * STEP);
  }

  return (
    <div>
      <div className="ripz-stage relative mx-auto h-[300px] w-full max-w-[390px] overflow-hidden select-none cursor-grab" style={{ touchAction: 'pan-y' }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}
        role="group" aria-label={`Pack wheel. ${front.label} in front.`}>
        {n <= 1 ? (
          <div className="absolute left-1/2 top-4 -ml-[84px] ripz-idle ripz-glow" style={{ ['--ripz-2' as string]: color }}>
            <PrintedPack print={front.print} w={168} done={front.done} />
          </div>
        ) : (
          <div className="ripz-ring absolute left-1/2 top-6 w-[150px] h-[238px] -ml-[75px]"
            style={{ transform: `translateZ(-${RADIUS}px) rotateY(${angle}deg)`, transition: dragging ? 'none' : 'transform 420ms cubic-bezier(0.2, 0.9, 0.3, 1.15)' }}>
            {slots.map((it, i) => (
              <div key={`${it.key}-${i}`} className="ripz-ring-item" style={{ transform: `rotateY(${i * STEP}deg) translateZ(${RADIUS}px)` }}>
                <div className="ripz-face ripz-glow" style={{ ['--ripz-2' as string]: PACK_COLORS[it.print.color][1] }}><PrintedPack print={it.print} w={150} done={it.done} sheen={i === idxAt(angle)} /></div>
                <div className="ripz-face ripz-back"><PrintedPack print={it.print} w={150} back /></div>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="flex items-center justify-center gap-4 mt-2">
        {n > 1 && <button type="button" onClick={() => turn(1)} aria-label="Previous pack" className="p-2 rounded-xl border border-white/10 text-text-secondary hover:text-white"><ChevronLeft className="w-5 h-5" /></button>}
        <button type="button" disabled={spinning} onClick={() => pick(front)} className="px-5 py-2.5 rounded-xl font-black text-sm text-black disabled:opacity-60 max-w-[240px] truncate" style={{ background: color }}>
          {pickLabel(front)}
        </button>
        {n > 1 && <button type="button" onClick={() => turn(-1)} aria-label="Next pack" className="p-2 rounded-xl border border-white/10 text-text-secondary hover:text-white"><ChevronRight className="w-5 h-5" /></button>}
      </div>
      {n > 1 && spinLabel && (
        <button type="button" onClick={spin} disabled={spinning}
          className="mt-3 mx-auto flex items-center justify-center gap-2 h-11 px-6 rounded-full border border-accent/50 text-sm font-black text-white disabled:opacity-60 active:scale-95 transition-transform"
          style={{ background: 'linear-gradient(180deg, rgb(var(--accent-rgb)/0.22), rgb(var(--accent-rgb)/0.06))', boxShadow: '0 0 18px -6px rgb(var(--accent-rgb)/0.7)' }}>
          <Dices className={`w-4 h-4 text-accent ${spinning ? 'animate-spin' : ''}`} /> {spinning ? 'Spinning…' : spinLabel}
        </button>
      )}
      {n > 1 && hint && <p className="text-center wf-readout text-[10px] font-bold text-text-tertiary mt-3">{hint}</p>}
    </div>
  );
}
