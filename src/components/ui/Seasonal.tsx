'use client';

import { useChristmas } from '@/lib/season';

/** The Santa hat that sits on the W of the header logo in December. */
export function SantaHat() {
  const on = useChristmas();
  if (!on) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/brand/santa-hat.webp" alt="" aria-hidden className="pointer-events-none absolute -left-[8px] -top-[11px] w-[31px] h-auto rotate-[-4deg] z-10 drop-shadow-[0_2px_3px_rgba(0,0,0,.3)]" />;
}

const FLAKE = "data:image/svg+xml;utf8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.4" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M12 2l-2 2M12 2l2 2M12 22l-2-2M12 22l2-2"/></svg>');

/** A few soft snowflakes drifting over the Home hero in December. */
export function Snowfall() {
  const on = useChristmas();
  if (!on) return null;
  const flakes = [[8, 12, 16, 0], [30, 30, 12, 3], [55, 8, 14, 6], [72, 22, 20, 1.5], [88, 10, 12, 4], [18, 48, 10, 2], [62, 44, 18, 5], [92, 52, 14, 7], [42, 62, 10, 2.5], [80, 70, 12, 0.8]];
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden z-[1]">
      {flakes.map(([x, y, s, delay], i) => (
        <span key={i} className="wf-flake absolute" style={{ left: `${x}%`, top: `${y}%`, width: s, height: s, WebkitMaskImage: `url("${FLAKE}")`, maskImage: `url("${FLAKE}")`, WebkitMaskSize: 'contain', maskSize: 'contain', animationDelay: `${delay}s` }} />
      ))}
    </div>
  );
}
