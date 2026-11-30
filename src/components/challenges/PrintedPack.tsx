'use client';

/**
 * A challenge's foil pack: one of the seven blank foils with the
 * challenge's own words printed on it by the app. Same foil, sheen and
 * glow as the Ripz packs, so anything an admin creates looks like part of
 * the same set. `w` is the pack width in px; everything scales from it.
 */
import { Check } from 'lucide-react';
import { PACK_COLORS, type PackPrint } from '@/lib/challengePack';

const RATIO = 1.585;

function bigSize(text: string, w: number): number {
  const longest = Math.max(...text.split(/\s+/).map((x) => x.length), 1);
  const lines = text.trim().split(/\s+/).length > 1 && text.length > 7 ? 2 : 1;
  const byWidth = (w * 0.86) / (longest * 0.5);
  return Math.min(lines === 2 ? w * 0.25 : w * 0.46, byWidth);
}

export function PrintedPack({ print, w, back, done, sheen = true, className = '' }: {
  print: PackPrint; w: number; back?: boolean; done?: boolean; sheen?: boolean; className?: string;
}) {
  const src = `/ripz/${print.color}_back.webp`;
  const big = bigSize(print.big, w);
  const twoLines = print.big.trim().split(/\s+/).length > 1 && print.big.length > 7;
  return (
    <div className={`relative select-none ${className}`} style={{ width: w, height: w * RATIO, ['--ripz-2' as string]: PACK_COLORS[print.color][1] }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" draggable={false} className="absolute inset-0 w-full h-full" style={back ? { filter: 'brightness(0.45)' } : done ? { filter: 'saturate(0.35) brightness(0.6)' } : undefined} />
      {!back && sheen && !done && (
        <div className="absolute inset-0 ripz-sheen" aria-hidden style={{ WebkitMaskImage: `url(${src})`, maskImage: `url(${src})`, WebkitMaskSize: '100% 100%', maskSize: '100% 100%' }} />
      )}
      {!back && (
        <div className="absolute inset-0 flex flex-col items-center text-center text-white" style={{ padding: `${w * 0.125}px ${w * 0.07}px ${w * 0.15}px`, textShadow: '0 1px 6px rgba(0,0,0,0.45)', opacity: done ? 0.3 : 1, fontFamily: "'Barlow Condensed', 'DM Sans', system-ui, sans-serif" }}>
          <div className="w-full flex justify-between items-baseline font-bold" style={{ fontSize: w * 0.048, letterSpacing: '0.1em', padding: `0 ${w * 0.05}px` }}>
            <span>WARFARE FITNESS</span><span className="italic font-extrabold uppercase" style={{ fontSize: w * 0.058 }}>{print.color}</span>
          </div>
          <div className="flex-1 flex flex-col items-center justify-center w-full min-h-0">
            <div className="italic font-extrabold uppercase" style={{ fontSize: big, lineHeight: 0.88, letterSpacing: '-0.01em', whiteSpace: twoLines ? 'normal' : 'nowrap', maxWidth: '100%' }}>{print.big}</div>
            {print.mid && <div className="italic font-extrabold uppercase" style={{ fontSize: Math.min(w * 0.125, (w * 0.86) / (print.mid.length * 0.5)), lineHeight: 1, marginTop: w * 0.02 }}>{print.mid}</div>}
          </div>
          {print.small && <div className="font-bold uppercase" style={{ fontSize: Math.min(w * 0.058, (w * 0.84) / (print.small.length * 0.62)), letterSpacing: '0.14em', lineHeight: 1.15 }}>{print.small}</div>}
        </div>
      )}
      {done && !back && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="rounded-full bg-accent flex items-center justify-center" style={{ width: w * 0.36, height: w * 0.36, boxShadow: '0 0 30px rgb(var(--accent-rgb) / 0.6)' }}>
            <Check className="text-black" strokeWidth={3.2} style={{ width: w * 0.2, height: w * 0.2 }} />
          </div>
        </div>
      )}
    </div>
  );
}
