'use client';

import { useChristmas } from '@/lib/season';

/** The Santa hat that sits on the W of the header logo in December. */
export function SantaHat() {
  const on = useChristmas();
  if (!on) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/brand/santa-hat.webp" alt="" aria-hidden className="pointer-events-none absolute -left-[8px] -top-[11px] w-[31px] h-auto rotate-[-4deg] z-10 drop-shadow-[0_2px_3px_rgba(0,0,0,.3)]" />;
}

// A six-armed ice crystal: each arm with two pairs of side branches.
const ARM = 'M12 12V1.5M12 4.2l-2.2-2M12 4.2l2.2-2M12 7.6l-2.8-2.3M12 7.6l2.8-2.3';
const FLAKE = "data:image/svg+xml;utf8," + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="0.9" stroke-linecap="round">${[0, 60, 120, 180, 240, 300].map((r) => `<path transform="rotate(${r} 12 12)" d="${ARM}"/>`).join('')}<circle cx="12" cy="12" r="1.1" fill="white" stroke="none"/></svg>`);

// x %, size px, fall duration s, start delay s, blur px, opacity. Big near
// ones fall fast and soft-focus; small far ones drift slowly and sharp.
const FLAKES: [number, number, number, number, number, number][] = [
  [6, 9, 11, -2, 0, .55], [14, 14, 8, -6, 0, .8], [22, 6, 13, -9, 0, .45], [31, 18, 7, -3, 1.2, .55],
  [39, 8, 12, -11, 0, .6], [47, 11, 10, -1, 0, .7], [55, 5, 14, -7, 0, .4], [63, 22, 6.5, -4, 2, .45],
  [70, 9, 11, -10, 0, .65], [78, 13, 9, -5, 0, .75], [85, 7, 12.5, -8, 0, .5], [92, 16, 8.5, -2.5, .8, .6],
  [18, 4, 15, -12, 0, .35], [51, 4, 16, -3.5, 0, .35], [88, 4, 15.5, -13, 0, .35], [74, 26, 7.5, -9.5, 3, .3],
];

/**
 * Snow over the Home hero in December: crystals of different sizes falling
 * at different speeds and depths, swaying as they go. Rendered first in the
 * hero so the athlete and the greeting sit in front of it.
 */
export function Snowfall() {
  const on = useChristmas();
  if (!on) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {FLAKES.map(([x, size, dur, delay, blur, op], i) => (
        <span key={i} className="wf-flake absolute top-0" style={{
          left: `${x}%`, width: size, height: size, opacity: op, filter: blur ? `blur(${blur}px)` : undefined,
          WebkitMaskImage: `url("${FLAKE}")`, maskImage: `url("${FLAKE}")`, WebkitMaskSize: 'contain', maskSize: 'contain',
          animationDuration: `${dur}s, ${dur / 2.6}s`, animationDelay: `${delay}s, ${delay}s`,
        }} />
      ))}
    </div>
  );
}
