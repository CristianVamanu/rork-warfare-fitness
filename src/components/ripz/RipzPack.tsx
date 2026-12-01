'use client';

/**
 * The pack. Slash a finger across it in any direction: a blade follows the
 * finger and the pack is cut in two along that line, the halves fall away
 * and the challenge is dealt. A swipe that only clips a corner cuts
 * nothing. Keyboard and screen-reader users get a plain "Rip it open"
 * button that does the same thing.
 */
import { useEffect, useRef, useState, useCallback } from 'react';
import { ChevronsRight, ChevronLeft } from 'lucide-react';
import { RIPZ_TIERS, isTimed, type RipzChallenge, type RipzPackDef } from '@/lib/ripz';
import { packVars, PackArt } from './RipzWheel';
import { RipzAudio, buzz } from './ripzAudio';
import { SlashPack, type SlashHandle } from '@/components/challenges/RipPack';


export function RipzPack({ challenge, audio, packKey, onRevealed, pack, onBack }: {
  /** Back to the wheel while the pack is still sealed: a mis-tap costs nothing. */
  onBack?: () => void;
  /** Which coloured pack was picked off the wheel. */
  pack: RipzPackDef;
  challenge: RipzChallenge;
  audio: RipzAudio;
  /** Changes for every new pack, so state resets without a remount flash. */
  packKey: number;
  onRevealed: () => void;
}) {
  const [phase, setPhase] = useState<'sealed' | 'opening' | 'revealed'>('sealed');
  const [shown, setShown] = useState(0);
  const tier = RIPZ_TIERS[challenge.tier];

  useEffect(() => {
    setPhase('sealed'); setShown(0);
  }, [packKey]);

  const open = useCallback(() => {
    if (phase !== 'sealed') return;
    setPhase('opening');
    audio.dragEnd(); audio.rip(); buzz([30, 40, 90]);
    window.setTimeout(() => setPhase('revealed'), 420);
  }, [phase, audio]);

  // Count the number up once the card is out, ticking as it climbs.
  useEffect(() => {
    if (phase !== 'revealed') return;
    const total = challenge.count; const start = performance.now(); const dur = 650 + Math.min(total, 120) * 6;
    let raf = 0; let last = -1;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / dur);
      const n = Math.max(1, Math.round((1 - Math.pow(1 - k, 3)) * total));
      if (n !== last) { last = n; setShown(n); if (n % 2 === 0 || n === total) audio.tick(n / 200); }
      if (k < 1) raf = requestAnimationFrame(step);
      else { audio.sting(['rookie', 'soldier', 'veteran', 'elite', 'legend'].indexOf(challenge.tier)); buzz(challenge.tier === 'elite' || challenge.tier === 'legend' ? [40, 30, 40, 30, 120] : 60); onRevealed(); }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const slash = useRef<SlashHandle>(null);
  const sealed = phase === 'sealed';
  return (
    <div className="relative mx-auto w-[240px] h-[380px] select-none">
      {/* The challenge card: sits behind the pack, rises out when it opens. */}
      <div
        className={`absolute inset-x-3 top-6 bottom-3 rounded-2xl border bg-surface flex flex-col items-center justify-center text-center px-3 transition-all duration-500 ${phase === 'revealed' ? 'opacity-100 scale-100 ripz-card-in' : 'opacity-0 scale-90'}`}
        style={{ borderColor: tier.color, boxShadow: phase === 'revealed' ? `0 0 46px ${tier.color}55, inset 0 0 30px ${tier.color}18` : 'none' }}
        aria-live="polite"
      >
        {phase === 'revealed' && (
          <>
            <p className="wf-readout text-[10px] font-bold" style={{ color: tier.color }}>{tier.label} pull</p>
            <p className="text-[92px] leading-none font-black text-white tabular-nums mt-2" style={{ textShadow: `0 0 28px ${tier.color}88` }}>{shown}{isTimed(challenge.move) && <span className="text-3xl">s</span>}</p>
            <p className="text-xl font-black text-white uppercase mt-2">{challenge.move.name}</p>
            <p className="text-xs text-text-secondary mt-2">{isTimed(challenge.move) ? 'Hold it for the full time. The timer starts when you are ready.' : 'Break them into sets if you need to. All of them count.'}</p>
          </>
        )}
      </div>

      {/* The pack itself: slashed open. It sits 20px out on every side so a
          slash can begin and end beside the pack. */}
      <div className="absolute" style={{ left: -20, top: -20, ...packVars(pack) }}>
        <SlashPack ref={slash} key={packKey} w={240} color={pack.colors[1]} audio={audio} quietCut
          art={() => <div className="relative" style={{ width: 240, height: 380 }}><PackArt pack={pack} w={240} /></div>}
          onCut={open} />
      </div>

      {sealed && (
        <div className="absolute inset-x-0 -bottom-[92px] flex flex-col items-center gap-3">
          <p className="flex items-center gap-1 wf-readout text-[11px] font-bold text-accent ripz-hint">Slash the pack to rip it <ChevronsRight className="w-4 h-4" /></p>
          {onBack && (
            <button type="button" onClick={() => { audio.dragEnd(); onBack(); }} className="flex items-center gap-1 px-4 py-2 rounded-xl border border-white/15 text-sm font-semibold text-text-secondary hover:text-white">
              <ChevronLeft className="w-4 h-4" /> Choose another pack
            </button>
          )}
          <button type="button" onClick={() => slash.current?.slash()} className="sr-only focus:not-sr-only focus:text-xs focus:text-white focus:underline">Rip it open</button>
        </div>
      )}
    </div>
  );
}
