'use client';

/**
 * One sealed pack, ripped open with a tap or a swipe across it. It shakes,
 * flashes and gives, then `children` (what was inside) takes its place.
 * Used to start a challenge and to open a day's pack.
 */
import { useMemo, useRef, useState } from 'react';
import { ChevronsRight } from 'lucide-react';
import { PACK_COLORS, type PackPrint } from '@/lib/challengePack';
import { RipzAudio, buzz } from '@/components/ripz/ripzAudio';
import { PrintedPack } from './PrintedPack';

export function RipPack({ print, w = 200, label = 'Rip it open', busy, onOpen, opened, children }: {
  print: PackPrint; w?: number; label?: string; busy?: boolean;
  /** Called once when the pack gives. */
  onOpen: () => void;
  /** When true the pack is gone and `children` show. */
  opened: boolean;
  children?: React.ReactNode;
}) {
  const audio = useMemo(() => new RipzAudio(), []);
  const [tearing, setTearing] = useState(false);
  const start = useRef<number | null>(null);
  const color = PACK_COLORS[print.color][1];

  function rip() {
    if (tearing || opened || busy) return;
    audio.unlock(); audio.rip(); buzz([30, 40, 90]);
    setTearing(true);
    window.setTimeout(() => { setTearing(false); onOpen(); }, 430);
  }

  if (opened) return <div className="ripz-card-in">{children}</div>;
  return (
    <div className="flex flex-col items-center">
      <div
        role="button" tabIndex={0} aria-label={label}
        onClick={rip} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); rip(); } }}
        onPointerDown={(e) => { start.current = e.clientX; }}
        onPointerMove={(e) => { if (start.current != null && Math.abs(e.clientX - start.current) > 60) { start.current = null; rip(); } }}
        onPointerUp={() => { start.current = null; }}
        className={`relative cursor-pointer ripz-glow ${tearing ? '' : 'ripz-idle'}`}
        style={{ ['--ripz-2' as string]: color, touchAction: 'pan-y', transform: tearing ? 'scale(1.06) rotate(-2deg)' : undefined, transition: 'transform 0.4s cubic-bezier(0.3, 1.6, 0.5, 1)' }}
      >
        <PrintedPack print={print} w={w} />
        {tearing && <div className="absolute inset-0 rounded-xl bg-white ripz-flash" aria-hidden />}
      </div>
      <button type="button" onClick={rip} disabled={busy || tearing}
        className="mt-4 h-12 px-7 rounded-2xl font-black text-black flex items-center gap-2 disabled:opacity-60 active:scale-95 transition-transform"
        style={{ background: color, boxShadow: `0 0 26px -6px ${color}` }}>
        {label} <ChevronsRight className="w-5 h-5 ripz-hint" />
      </button>
    </div>
  );
}
