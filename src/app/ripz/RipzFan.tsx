'use client';

import { useEffect } from 'react';
import { RIPZ_PACKS } from '@/lib/ripz';
import { ringOffset } from '@/lib/freePlanPick';
import { packImage } from '@/components/ripz/RipzWheel';
import { pose, type useFan } from '@/components/public/useFan';
import s from '@/components/public/slash.module.css';

/** The Ripz packs in the fan. */
export function RipzFan({ fan, still }: { fan: ReturnType<typeof useFan>; still?: boolean }) {
  const { place } = fan;
  useEffect(place, [place]);
  // The rip screen uses the full-size render; fetch it while the pack is in front.
  useEffect(() => { const im = new Image(); im.src = packImage(RIPZ_PACKS[fan.index]); }, [fan.index]);
  return (
    <div className={`${s.fan} ${still ? s.still : ''}`} role="group" aria-label="Packs" inert={still} {...fan.bind}>
      {RIPZ_PACKS.map((p, i) => (
        <button key={p.id} type="button" style={pose(ringOffset(i, 0, RIPZ_PACKS.length, true))} tabIndex={i === fan.index ? 0 : -1} aria-label={i === fan.index ? `Rip the ${p.label} pack` : `Bring the ${p.label} pack to the front`}
          onClick={fan.press(i)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={packImage(p, { small: true })} alt="" width={380} height={603} draggable={false} />
        </button>
      ))}
    </div>
  );
}
