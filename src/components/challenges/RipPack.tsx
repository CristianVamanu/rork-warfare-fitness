'use client';

/**
 * One sealed pack, torn open the way the Ripz pack is: drag a finger
 * across it and a bright tear runs along the top behind your finger, the
 * pack crackling and shaking harder the further it gets. Past the end the
 * top strip flies off, the pack drops away with a flash and what was
 * inside (`children`) takes its place. Letting go early springs it shut.
 * The button underneath does the same tear by itself, for anyone who
 * would rather tap (and for keyboards and screen readers).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronsRight } from 'lucide-react';
import { PACK_COLORS, type PackPrint } from '@/lib/challengePack';
import { RipzAudio, buzz } from '@/components/ripz/ripzAudio';
import { PrintedPack } from './PrintedPack';

const OPEN_AT = 0.9;
const RATIO = 1.5855;

export function RipPack({ print, w = 200, label = 'Rip it open', busy, onOpen, opened, children }: {
  print: PackPrint; w?: number; label?: string; busy?: boolean;
  /** Called once when the pack gives. */
  onOpen: () => void;
  /** When true the pack is gone and `children` show. */
  opened: boolean;
  children?: React.ReactNode;
}) {
  const audio = useMemo(() => new RipzAudio(), []);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<'sealed' | 'opening'>('sealed');
  const [jitter, setJitter] = useState({ x: 0, y: 0, r: 0 });
  const drag = useRef<{ lastX: number; lastT: number; lastBuzz: number } | null>(null);
  const progressRef = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const timer = useRef<number | null>(null);
  useEffect(() => () => { cancelAnimationFrame(raf.current); if (timer.current) window.clearTimeout(timer.current); audio.dragEnd(); }, [audio]);

  const color = PACK_COLORS[print.color][1];
  const h = w * RATIO;
  const strip = Math.round(h * 0.153);      // where the Ripz pack tears: just under the crimp
  const sealed = phase === 'sealed';

  function give() {
    if (phase !== 'sealed') return;
    setPhase('opening'); setProgress(1); progressRef.current = 1; setJitter({ x: 0, y: 0, r: 0 });
    audio.dragEnd(); audio.rip(); buzz([30, 40, 90]);
    timer.current = window.setTimeout(() => { onOpen(); }, 520);
  }
  // If the caller could not open it after all (a failed request), seal it again.
  useEffect(() => {
    if (phase !== 'opening' || opened || busy) return;
    const t = window.setTimeout(() => { setPhase('sealed'); setProgress(0); progressRef.current = 0; }, 1400);
    return () => window.clearTimeout(t);
  }, [phase, opened, busy]);

  function down(e: React.PointerEvent) {
    if (!sealed || busy) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { lastX: e.clientX, lastT: performance.now(), lastBuzz: 0 };
    audio.unlock(); audio.dragStart();
  }
  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || !sealed || !box.current) return;
    const bw = box.current.getBoundingClientRect().width || 1;
    const now = performance.now();
    const dx = Math.abs(e.clientX - d.lastX);
    const speed = Math.min(1, dx / Math.max(1, now - d.lastT) / 1.2);
    d.lastX = e.clientX; d.lastT = now;
    const p = Math.min(1, progressRef.current + dx / (bw * 0.95));
    progressRef.current = p; setProgress(p);
    audio.dragMove(speed);
    const amp = 1 + p * 5;
    setJitter({ x: (Math.random() - 0.5) * amp, y: (Math.random() - 0.5) * amp, r: (Math.random() - 0.5) * amp * 0.6 });
    if (p - d.lastBuzz > 0.12) { d.lastBuzz = p; buzz(8); }
    if (p >= OPEN_AT) { drag.current = null; give(); }
  }
  function up() {
    if (!drag.current) return;
    drag.current = null; audio.dragEnd();
    if (sealed) { progressRef.current = 0; setProgress(0); setJitter({ x: 0, y: 0, r: 0 }); }
  }
  // The button: the same tear, run across by itself.
  function auto() {
    if (!sealed || busy) return;
    audio.unlock(); audio.dragStart();
    const t0 = performance.now(), dur = 420;
    let lastBuzz = 0;
    const frame = (now: number) => {
      const p = Math.min(1, (now - t0) / dur);
      progressRef.current = p; setProgress(p);
      audio.dragMove(0.8);
      const amp = 1 + p * 5;
      setJitter({ x: (Math.random() - 0.5) * amp, y: (Math.random() - 0.5) * amp, r: (Math.random() - 0.5) * amp * 0.6 });
      if (p - lastBuzz > 0.2) { lastBuzz = p; buzz(8); }
      if (p >= OPEN_AT) { give(); return; }
      raf.current = requestAnimationFrame(frame);
    };
    raf.current = requestAnimationFrame(frame);
  }

  if (opened) return <div className="ripz-card-in">{children}</div>;
  return (
    <div className="flex flex-col items-center select-none">
      <div
        ref={box} role="img" aria-label="Sealed pack"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        className={`relative ${sealed ? (progress === 0 ? 'ripz-idle cursor-grab' : 'cursor-grabbing') : 'pointer-events-none'}`}
        style={{ width: w, height: h, ['--ripz-2' as string]: color, touchAction: 'none', transform: sealed && progress > 0 ? `translate(${jitter.x}px, ${jitter.y}px) rotate(${jitter.r}deg)` : undefined }}
      >
        {/* The torn-off top strip: the top slice of the same pack. */}
        <div className="absolute inset-x-0 top-0 overflow-hidden ripz-glow transition-all duration-500 ease-out"
          style={{ height: strip, ...(sealed
            ? { transform: `rotate(${progress * 3}deg) translateY(${-progress * 6}px)`, transformOrigin: '100% 100%', transitionDuration: '0ms' }
            : { transform: `translate(${w * 0.3}px, ${-h * 0.4}px) rotate(28deg)`, opacity: 0 }) }}>
          <PrintedPack print={print} w={w} sheen={sealed && progress === 0} />
        </div>
        {/* The rest of it, which drops away once the top is off. */}
        <div className={`absolute inset-x-0 bottom-0 overflow-hidden ripz-glow transition-all duration-500 ${sealed ? '' : 'translate-y-10 opacity-0 scale-95'}`} style={{ top: strip }}>
          <div className="absolute inset-x-0" style={{ top: -strip }}><PrintedPack print={print} w={w} sheen={sealed && progress === 0} /></div>
        </div>
        {/* The tear: a dashed guide, and a bright cut that follows the finger. */}
        {sealed && (
          <div className="absolute inset-x-0 h-2" style={{ top: strip - 4 }} aria-hidden>
            <div className="absolute inset-x-2 top-[3px] border-t-2 border-dashed border-white/70" />
            <div className="absolute left-0 top-0 h-2 rounded-r-full bg-white shadow-[0_0_14px_4px_rgba(255,255,255,0.85)]" style={{ width: `${progress * 100}%` }} />
          </div>
        )}
        {!sealed && <div className="absolute inset-0 rounded-xl bg-white ripz-flash" aria-hidden />}
      </div>
      <p className="flex items-center gap-1 wf-readout text-[11px] font-bold text-accent ripz-hint mt-4">Swipe across the top to rip <ChevronsRight className="w-4 h-4" /></p>
      <button type="button" onClick={auto} disabled={busy || !sealed}
        className="mt-3 h-12 px-7 rounded-2xl font-black text-black flex items-center gap-2 disabled:opacity-60 active:scale-95 transition-transform"
        style={{ background: color, boxShadow: `0 0 26px -6px ${color}` }}>
        {label}
      </button>
    </div>
  );
}
