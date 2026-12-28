'use client';

/**
 * The body on Progress: three pictures of one person (front, side, back).
 * Swipe or use the buttons to turn, tap a muscle to pick it.
 *
 * Files (public/progress/figure-<male|female>-<front|side|back>…)
 *   .webp           the cut-out picture, shown exactly as it is
 *   -muscles.png    same shape, half size: region number × 16 for every point
 *                   (see lib/muscleMap), 0 where there is no muscle
 *
 * A picked muscle is painted amber over the picture with the picture's own
 * light and shade, so it looks lit and not coloured in. If a picture cannot
 * load, `onFail` lets the caller fall back to flat artwork.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import type { Muscle } from '@/lib/muscleRecovery';
import { REGION_ID_STEP, SELECT_COLOUR, hexToRgb, muscleOfRegion } from '@/lib/muscleMap';
import s from './body.module.css';

type Picture = 'front' | 'side' | 'back';
/** Once round: the second side is the first one mirrored. */
const ROUND: { picture: Picture; mirrored?: boolean; label: string }[] = [
  { picture: 'front', label: 'Front' }, { picture: 'side', label: 'Side' }, { picture: 'back', label: 'Back' }, { picture: 'side', mirrored: true, label: 'Other side' },
];
const PICTURES: Picture[] = ['front', 'side', 'back'];
const SEEN_FROM_BACK: Muscle[] = ['back', 'traps', 'triceps', 'glutes', 'hamstrings', 'calves'];
const SWIPE = 46;

interface Loaded { img: HTMLImageElement; ids: Uint8Array; w: number; h: number }
const image = (src: string) => new Promise<HTMLImageElement>((done, fail) => { const i = new Image(); i.decoding = 'async'; i.onload = () => done(i); i.onerror = fail; i.src = src; });
const sheet = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

async function load(base: string): Promise<Loaded> {
  const [img, map] = await Promise.all([image(`${base}.webp`), image(`${base}-muscles.png`)]);
  const w = map.naturalWidth, h = map.naturalHeight, g = sheet(w, h).getContext('2d', { willReadFrequently: true })!;
  g.drawImage(map, 0, 0);
  const px = g.getImageData(0, 0, w, h).data, ids = new Uint8Array(w * h);
  for (let i = 0; i < ids.length; i++) ids[i] = Math.round(px[i * 4] / REGION_ID_STEP);
  return { img, ids, w, h };
}

/** The picked muscle in amber, on an otherwise empty sheet the size of the picture, and the box it fills (0 to 1). */
function light({ img, ids, w, h }: Loaded, m: Muscle): { sheet: HTMLCanvasElement; box: [number, number, number, number] } | null {
  const on = new Float32Array(w * h); let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let i = 0; i < on.length; i++) if (ids[i] && muscleOfRegion(ids[i]) === m) { on[i] = 1; const x = i % w, y = (i / w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < 0) return null;
  // Soft edge: the shape averaged along rows, then columns, twice.
  const R = 2, blur = (from: Float32Array, step: number) => { const to = new Float32Array(from.length); for (let i = 0; i < from.length; i++) { let t = 0; for (let k = -R; k <= R; k++) t += from[i + k * step] ?? 0; to[i] = t / (R * 2 + 1); } return to; };
  const soft = blur(blur(blur(blur(on, 1), w), 1), w);
  const mask = sheet(w, h), mg = mask.getContext('2d')!, md = mg.createImageData(w, h);
  for (let i = 0; i < soft.length; i++) md.data[i * 4 + 3] = soft[i] * 255;
  mg.putImageData(md, 0, 0);
  const W = img.naturalWidth, H = img.naturalHeight, out = sheet(W, H), g = out.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, W, H), p = d.data, [r, gr, b] = hexToRgb(SELECT_COLOUR).map((v) => v * 255);
  for (let i = 0; i < p.length; i += 4) {
    if (!p[i + 3]) continue;
    const lum = (p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11) / 255;
    const cloth = Math.max(0, 1 - lum / 0.2); // black cloth has no light to borrow, so it gets a little
    const t = Math.min(1, Math.max(0, (lum - 0.08) / 0.6)), k = Math.max(t * t * (3 - 2 * t), cloth * 0.56), hot = Math.max(0, lum - 0.62) * 1.5;
    p[i] = r * (0.40 + 0.64 * k) + 255 * hot * 0.5; p[i + 1] = gr * (0.24 + 0.80 * k) + 240 * hot * 0.5; p[i + 2] = b * (0.08 + 0.92 * k) + 190 * hot * 0.5;
  }
  g.putImageData(d, 0, 0);
  g.globalCompositeOperation = 'destination-in'; g.imageSmoothingQuality = 'high'; g.drawImage(mask, 0, 0, W, H);
  return { sheet: out, box: [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h] };
}

export function BodyFigure({ figure, selected, turnTo, onSelect, onFail, onCloseUp }: {
  figure: 'male' | 'female';
  selected: Muscle | null;
  /** Turns the figure so this muscle faces the member. A new object turns it again. */
  turnTo?: { muscle: Muscle } | null;
  onSelect: (m: Muscle | null) => void;
  onFail: () => void;
  /** A picture of the selected muscle, taken from the figure. */
  onCloseUp?: (m: Muscle, image: string) => void;
}) {
  const [at, setAt] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [pictures, setPictures] = useState<Partial<Record<Picture, Loaded>>>({});
  const overlays = useRef<Partial<Record<Picture, HTMLCanvasElement | null>>>({});
  const live = useRef({ onFail, onCloseUp });
  useEffect(() => { live.current = { onFail, onCloseUp }; });
  const base = `/progress/figure-${figure}`;

  // The front first, so it is there at once; the other two follow.
  useEffect(() => {
    let dead = false; setPictures({});
    const get = (p: Picture) => load(`${base}-${p}`).then((x) => { if (!dead) setPictures((all) => ({ ...all, [p]: x })); });
    get('front').then(() => Promise.all([get('back'), get('side')])).catch(() => { if (!dead) live.current.onFail(); });
    return () => { dead = true; };
  }, [base]);

  const seenFrom = useCallback((m: Muscle) => (SEEN_FROM_BACK.includes(m) ? 2 : 0), []);
  useEffect(() => { if (turnTo) { setSpinning(false); setAt(seenFrom(turnTo.muscle)); } }, [turnTo, seenFrom]);
  useEffect(() => { if (!spinning) return; const t = setInterval(() => setAt((x) => (x + 1) % ROUND.length), 1400); return () => clearInterval(t); }, [spinning]);

  const shown = ROUND[at];
  useEffect(() => {
    for (const p of PICTURES) {
      const cv = overlays.current[p], pic = pictures[p]; if (!cv || !pic) continue;
      const lit = selected ? light(pic, selected) : null;
      if (!lit) { cv.dataset.on = '0'; continue; }
      cv.width = lit.sheet.width; cv.height = lit.sheet.height; cv.getContext('2d')?.drawImage(lit.sheet, 0, 0); cv.dataset.on = '1';
      if (selected && p === ROUND[seenFrom(selected)].picture) {
        const W = cv.width, H = cv.height, [x0, y0, x1, y1] = lit.box, ratio = 0.62;
        const w = Math.max((x1 - x0) * W * 1.12, (y1 - y0) * H * 1.12 / ratio, 360), h = w * ratio, c = sheet(400, Math.round(400 * ratio)), g = c.getContext('2d')!;
        g.imageSmoothingQuality = 'high'; g.scale(400 / w, 400 / w); g.translate(w / 2 - (x0 + x1) / 2 * W, h / 2 - (y0 + y1) / 2 * H);
        g.drawImage(pic.img, 0, 0); g.drawImage(lit.sheet, 0, 0);
        live.current.onCloseUp?.(selected, c.toDataURL('image/png'));
      }
    }
  }, [selected, pictures, seenFrom]);

  const drag = useRef<{ x: number; y: number; from: number; moved: boolean } | null>(null);
  const tap = (e: React.PointerEvent<HTMLDivElement>) => {
    const pic = pictures[shown.picture], el = e.currentTarget.querySelector<HTMLElement>('[data-shown="1"]'); if (!pic || !el) return;
    const r = el.getBoundingClientRect(); let x = (e.clientX - r.left) / r.width; const y = (e.clientY - r.top) / r.height; if (shown.mirrored) x = 1 - x;
    const id = x >= 0 && x < 1 && y >= 0 && y < 1 ? pic.ids[Math.floor(y * pic.h) * pic.w + Math.floor(x * pic.w)] : 0;
    const m = id ? muscleOfRegion(id) : null;
    onSelect(m && m === selected ? null : m);
  };

  return (
    <div className={s.stage}>
      <div aria-hidden className={s.beam} />
      <div aria-hidden className={s.floor}><i /><i /><i /><i /></div>
      <div role="img" aria-label="Your body. Swipe to turn it, tap a muscle for details." className={s.figure} data-view={shown.label} data-ready={PICTURES.every((p) => pictures[p]) ? '1' : '0'}
        onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, from: at, moved: false }; e.currentTarget.setPointerCapture?.(e.pointerId); }}
        onPointerMove={(e) => { const d = drag.current; if (!d) return; const n = Math.trunc((e.clientX - d.x) / SWIPE); if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) d.moved = true; if (n) setSpinning(false); setAt((((d.from + n) % 4) + 4) % 4); }}
        onPointerUp={(e) => { const d = drag.current; drag.current = null; if (d && !d.moved) tap(e); }}
        onPointerCancel={() => { drag.current = null; }}>
        {PICTURES.map((p) => pictures[p] && (
          <div key={p} className={s.person} data-shown={shown.picture === p ? '1' : '0'} style={{ aspectRatio: `${pictures[p]!.w} / ${pictures[p]!.h}`, ['--flip' as string]: p === 'side' && at === 3 ? -1 : 1 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${base}-${p}.webp`} alt="" draggable={false} />
            <canvas ref={(c) => { overlays.current[p] = c; }} data-on="0" />
          </div>
        ))}
      </div>
      <div className={s.views} role="group" aria-label="View">
        {ROUND.slice(0, 3).map((v, i) => (
          <button key={v.label} type="button" aria-label={`${v.label} view`} aria-pressed={shown.picture === v.picture} onClick={() => { setSpinning(false); setAt(i); }}>
            {pictures[v.picture] && <span style={{ ['--shot' as string]: `url(${base}-${v.picture}.webp)` }} />}
          </button>
        ))}
      </div>
      <button type="button" className={s.spin} aria-label="Turn slowly" aria-pressed={spinning} onClick={() => setSpinning((x) => !x)}><RotateCw size={15} /></button>
    </div>
  );
}
