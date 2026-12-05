'use client';

/**
 * A challenge's foil pack: the Ripz pack itself (the same crumpled foil,
 * logo and crosshair, one per colour) with the label at the bottom left
 * blank, and the challenge's own words printed there by the app. Anything
 * an admin creates is a pack from the same set as the 30-day Ripz
 * challenge. `w` is the pack width in px; everything scales from it.
 */
import { Check } from 'lucide-react';
import { PACK_COLORS, type PackPrint } from '@/lib/challengePack';

const RATIO = 1.5855;

/** The two label lines, as the Ripz packs set them: "LUNGES CHALLENGE" / "PACK". */
export function packLabel(print: PackPrint): [string, string] {
  return [`${print.big} ${print.mid}`.trim(), print.small.trim()];
}

export function PrintedPack({ print, w, back, done, sheen = true, className = '' }: {
  print: PackPrint; w: number; back?: boolean; done?: boolean; sheen?: boolean; className?: string;
}) {
  const src = back ? `/ripz/${print.color}_back.webp` : `/ripz/${print.color}_blank${w <= 200 ? '_sm' : ''}.webp`;
  const [l1, l2] = packLabel(print);
  // Sized like the printed Ripz label, shrinking only when the words are long.
  const size = (t: string) => Math.min(w * 0.064, (w * 0.86) / (Math.max(t.length, 1) * 0.74));
  return (
    <div className={`relative select-none ${className}`} style={{ width: w, height: w * RATIO, ['--ripz-2' as string]: PACK_COLORS[print.color][1] }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" draggable={false} className="absolute inset-0 w-full h-full" style={back ? { filter: 'brightness(0.5)' } : done ? { filter: 'saturate(0.3) brightness(0.55)' } : undefined} />
      {!back && sheen && !done && (
        <div className="absolute inset-0 ripz-sheen" aria-hidden style={{ WebkitMaskImage: `url(${src})`, maskImage: `url(${src})`, WebkitMaskSize: '100% 100%', maskSize: '100% 100%' }} />
      )}
      {!back && (
        // White by an inline colour, not the text-white class: the light themes
        // turn every text-white dark so it reads on light cards, which made
        // this label dark on the coloured foil. The foil is the same in every
        // theme, so its print is too. The shadow keeps it legible on the
        // brighter packs (gold, red).
        <div className="absolute inset-x-0 flex flex-col items-center justify-center text-center font-extrabold uppercase"
          style={{ color: '#FFFFFF', top: `${w * RATIO * 0.715}px`, height: `${w * RATIO * 0.17}px`, padding: `0 ${w * 0.06}px`, letterSpacing: '0.07em', lineHeight: 1.18, textShadow: '0 1px 2px rgba(0,0,0,0.75), 0 0 8px rgba(0,0,0,0.55)', opacity: done ? 0.5 : 1 }}>
          {l1 && <span style={{ fontSize: size(l1), whiteSpace: 'nowrap' }}>{l1}</span>}
          {l2 && <span style={{ fontSize: size(l2), whiteSpace: 'nowrap' }}>{l2}</span>}
        </div>
      )}
      {done && !back && (
        <div className="absolute inset-x-0 flex items-center justify-center" style={{ top: `${w * RATIO * 0.34}px`, height: `${w * RATIO * 0.3}px` }}>
          <div className="rounded-full bg-accent flex items-center justify-center" style={{ width: w * 0.4, height: w * 0.4, boxShadow: '0 0 30px rgb(var(--accent-rgb) / 0.6)' }}>
            <Check className="text-black" strokeWidth={3.2} style={{ width: w * 0.22, height: w * 0.22 }} />
          </div>
        </div>
      )}
    </div>
  );
}
