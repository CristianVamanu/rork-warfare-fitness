'use client';

/**
 * One sealed pack, opened with a slash. Swipe a finger across it in any
 * direction: a bright blade follows the finger, and the moment the stroke
 * has crossed the pack it is cut in two along that exact line. The halves
 * fall apart, sparks fly off the cut, and what the caller passes as
 * `children` takes the pack's place. A swipe that only clips a corner cuts
 * nothing. The button underneath makes the same cut by itself, for anyone
 * who would rather tap (and for keyboards and screen readers).
 */
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { PACK_COLORS, type PackPrint } from '@/lib/challengePack';
import { RipzAudio, buzz } from '@/components/ripz/ripzAudio';
import { PrintedPack } from './PrintedPack';

const RATIO = 1.5855;
/** Room round the pack so a slash can start and end outside it. */
export const SLASH_PAD = 40;
const PAD = SLASH_PAD;
/** How much of the pack's width a stroke must cross to count as a cut. */
const MIN_CHORD = 0.6;
const TRAIL_MS = 170;

type Pt = { x: number; y: number };
type Cut = { a: Pt[]; b: Pt[]; n: Pt; mid: Pt; len: number; angle: number; sparks: { x: number; y: number; dx: number; dy: number; s: number }[] };

/** The part of segment s→c inside the w×h box, as [t0, t1] along it, or null. */
function clipToBox(s: Pt, c: Pt, w: number, h: number): [number, number] | null {
  let t0 = 0, t1 = 1;
  const dx = c.x - s.x, dy = c.y - s.y;
  for (const [p, q] of [[-dx, s.x], [dx, w - s.x], [-dy, s.y], [dy, h - s.y]] as const) {
    if (p === 0) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
    else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return [t0, t1];
}

/** The box on one side of the line through s along d (Sutherland–Hodgman, one edge). */
function halfOf(s: Pt, d: Pt, w: number, h: number, sign: 1 | -1): Pt[] {
  const side = (p: Pt) => sign * (d.x * (p.y - s.y) - d.y * (p.x - s.x));
  const box: Pt[] = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
  const out: Pt[] = [];
  for (let i = 0; i < box.length; i++) {
    const p = box[i], q = box[(i + 1) % box.length], sp = side(p), sq = side(q);
    if (sp >= 0) out.push(p);
    if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }); }
  }
  return out;
}

export interface SlashHandle { slash: () => void }

/**
 * The pack and the cut, with nothing round it: draws `art` (any pack
 * artwork, w wide), follows the finger with the blade, and when the stroke
 * crosses the pack splits it along that line and lets the halves fall.
 * `onCut` fires at the moment of the cut. `resetKey` puts a whole pack
 * back (a failed request, a new pack). The Ripz pack and the challenge
 * packs both open with this.
 */
export const SlashPack = forwardRef<SlashHandle, {
  w: number; color: string; art: (sheen: boolean) => React.ReactNode; disabled?: boolean;
  onCut: () => void; resetKey?: string | number;
  /** Share the caller's sound, and let it play the rip itself. */
  audio?: RipzAudio; quietCut?: boolean;
}>(function SlashPack({ w, color, art, disabled: busy, onCut, resetKey, audio: given, quietCut }, ref) {
  const own = useMemo(() => new RipzAudio(), []);
  const audio = given ?? own;
  const h = w * RATIO;
  const box = useRef<HTMLDivElement>(null);
  const stroke = useRef<{ start: Pt; pts: (Pt & { t: number })[] } | null>(null);
  const pts = useRef<(Pt & { t: number })[]>([]);
  const raf = useRef(0);
  const timers = useRef<number[]>([]);
  const [trail, setTrail] = useState<Pt[]>([]);
  const [cut, setCut] = useState<Cut | null>(null);
  const [fly, setFly] = useState(false);
  const sealed = !cut;

  useEffect(() => () => { cancelAnimationFrame(raf.current); timers.current.forEach((t) => window.clearTimeout(t)); audio.dragEnd(); }, [audio]);

  // The blade: only the last moments of the stroke, so it reads as a moving edge.
  function tick() {
    const now = performance.now();
    pts.current = pts.current.filter((p) => now - p.t < TRAIL_MS);
    setTrail(pts.current.map(({ x, y }) => ({ x, y })));
    if (pts.current.length > 0 || stroke.current) raf.current = requestAnimationFrame(tick);
  }
  const local = (e: { clientX: number; clientY: number }): Pt => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left - PAD, y: e.clientY - r.top - PAD };
  };

  function slice(s: Pt, c: Pt) {
    const len0 = Math.hypot(c.x - s.x, c.y - s.y) || 1;
    const d = { x: (c.x - s.x) / len0, y: (c.y - s.y) / len0 };
    const clip = clipToBox({ x: s.x - d.x * 2000, y: s.y - d.y * 2000 }, { x: s.x + d.x * 2000, y: s.y + d.y * 2000 }, w, h);
    if (!clip) return;
    const at = (t: number): Pt => ({ x: s.x - d.x * 2000 + d.x * 4000 * t, y: s.y - d.y * 2000 + d.y * 4000 * t });
    const p0 = at(clip[0]), p1 = at(clip[1]);
    const n = { x: -d.y, y: d.x };
    const len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const sparks = Array.from({ length: 14 }, () => {
      const k = Math.random(), sgn = Math.random() < 0.5 ? -1 : 1, v = 40 + Math.random() * 90;
      return { x: p0.x + (p1.x - p0.x) * k, y: p0.y + (p1.y - p0.y) * k, dx: n.x * sgn * v + d.x * (Math.random() - 0.3) * 70, dy: n.y * sgn * v + d.y * (Math.random() - 0.3) * 70 + 30, s: 3 + Math.random() * 5 };
    });
    stroke.current = null; audio.dragEnd(); if (!quietCut) { audio.rip(); buzz([20, 30, 90]); }
    setCut({ a: halfOf(s, d, w, h, 1), b: halfOf(s, d, w, h, -1), n, mid: { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 }, len, angle: Math.atan2(d.y, d.x) * 180 / Math.PI, sparks });
    requestAnimationFrame(() => requestAnimationFrame(() => setFly(true)));
    onCut();
  }
  // A new key means a whole pack again.
  useEffect(() => { setCut(null); setFly(false); pts.current = []; setTrail([]); }, [resetKey]);

  function down(e: React.PointerEvent) {
    if (!sealed || busy || !box.current) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const p = local(e);
    stroke.current = { start: p, pts: [{ ...p, t: performance.now() }] };
    pts.current = [{ ...p, t: performance.now() }];
    audio.unlock(); audio.dragStart();
    cancelAnimationFrame(raf.current); raf.current = requestAnimationFrame(tick);
  }
  function move(e: React.PointerEvent) {
    const st = stroke.current;
    if (!st || !sealed || !box.current) return;
    const p = local(e), last = pts.current[pts.current.length - 1];
    const now = performance.now();
    if (last) audio.dragMove(Math.min(1, Math.hypot(p.x - last.x, p.y - last.y) / Math.max(1, now - last.t) / 1.2));
    pts.current.push({ ...p, t: now });
    // A slash follows the hand, not where it first touched: measure the last
    // half second of the stroke, so a slow, deliberate cut counts as well as a flick.
    st.pts.push({ ...p, t: now });
    while (st.pts.length > 1 && now - st.pts[0].t > 500) st.pts.shift();
    const from = st.pts[0] ?? st.start;
    const clip = clipToBox(from, p, w, h);
    if (clip && Math.hypot(p.x - from.x, p.y - from.y) * (clip[1] - clip[0]) >= w * MIN_CHORD) slice(from, p);
  }
  function up() {
    if (!stroke.current) return;
    stroke.current = null; audio.dragEnd();
  }
  // The button: the same cut, drawn by itself corner to corner.
  function auto() {
    if (!sealed || busy) return;
    audio.unlock(); audio.dragStart();
    const s = { x: -24, y: h * 0.3 }, c = { x: w + 24, y: h * 0.64 };
    const t0 = performance.now(), dur = 150;
    const frame = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      pts.current.push({ x: s.x + (c.x - s.x) * k, y: s.y + (c.y - s.y) * k, t: now });
      setTrail(pts.current.map(({ x, y }) => ({ x, y })));
      if (k < 1) { raf.current = requestAnimationFrame(frame); return; }
      slice(s, c);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(frame);
  }
  useImperativeHandle(ref, () => ({ slash: auto }));

  const poly = (p: Pt[]) => `polygon(${p.map((q) => `${q.x.toFixed(1)}px ${q.y.toFixed(1)}px`).join(',')})`;
  const path = trail.map((p, i) => `${i ? 'L' : 'M'}${(p.x + PAD).toFixed(1)} ${(p.y + PAD).toFixed(1)}`).join(' ');
  const half = (sign: 1 | -1): React.CSSProperties => ({
    clipPath: poly(sign === 1 ? cut!.a : cut!.b),
    transition: 'transform 640ms cubic-bezier(0.2, 0.7, 0.3, 1), opacity 420ms ease-in 220ms',
    transform: fly ? `translate(${cut!.n.x * sign * 54}px, ${cut!.n.y * sign * 54 + (sign === 1 ? 70 : 96)}px) rotate(${sign * (cut!.n.x >= 0 ? 13 : -13)}deg)` : 'none',
    opacity: fly ? 0 : 1,
  });

  return (
    <div ref={box} role="img" aria-label="Sealed pack"
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      className={`relative ${sealed ? 'cursor-crosshair' : 'pointer-events-none'}`}
      style={{ width: w + PAD * 2, height: h + PAD * 2, touchAction: 'none', margin: -PAD / 2 }}>
      <div className="absolute" style={{ left: PAD, top: PAD, width: w, height: h, ['--ripz-2' as string]: color }}>
        {sealed ? (
          <div className="ripz-idle ripz-glow">{art(true)}</div>
        ) : (
          <>
            <div className="absolute inset-0 ripz-glow" style={half(1)}>{art(false)}</div>
            <div className="absolute inset-0 ripz-glow" style={half(-1)}>{art(false)}</div>
            {/* The cut itself: a white-hot line that widens and fades. */}
            <div className="absolute rounded-full bg-white" aria-hidden
              style={{ left: cut!.mid.x - (cut!.len + 60) / 2, top: cut!.mid.y - 3, width: cut!.len + 60, height: 6, boxShadow: `0 0 24px 8px #fff, 0 0 60px 18px ${color}`,
                transform: `rotate(${cut!.angle}deg) scaleY(${fly ? 0.1 : 1.6})`, opacity: fly ? 0 : 1, transition: 'transform 360ms ease-out, opacity 360ms ease-out' }} />
            {cut!.sparks.map((sp, i) => (
              <div key={i} className="absolute rounded-full" aria-hidden
                style={{ left: sp.x, top: sp.y, width: sp.s, height: sp.s, background: i % 3 ? '#fff' : color, boxShadow: `0 0 8px 2px ${color}`,
                  transform: fly ? `translate(${sp.dx}px, ${sp.dy}px) scale(0.2)` : 'none', opacity: fly ? 0 : 1, transition: `transform ${480 + (i % 5) * 60}ms cubic-bezier(0.1, 0.7, 0.3, 1), opacity ${480 + (i % 5) * 60}ms ease-in` }} />
            ))}
            <div className="absolute -inset-6 rounded-3xl bg-white ripz-flash" aria-hidden style={{ opacity: 0.5 }} />
          </>
        )}
      </div>
      {/* The blade. */}
      {trail.length > 1 && (
        <svg className="absolute inset-0 pointer-events-none" width={w + PAD * 2} height={h + PAD * 2} aria-hidden style={{ overflow: 'visible' }}>
          <path d={path} fill="none" stroke={color} strokeWidth={16} strokeLinecap="round" strokeLinejoin="round" opacity={0.45} style={{ filter: 'blur(6px)' }} />
          <path d={path} fill="none" stroke="#fff" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" style={{ filter: `drop-shadow(0 0 6px #fff) drop-shadow(0 0 14px ${color})` }} />
        </svg>
      )}
    </div>
  );
});

export function RipPack({ print, w = 200, label = 'Slash it open', hint = 'Slash across the pack', busy, onOpen, opened, children }: {
  print: PackPrint; w?: number; label?: string; hint?: string; busy?: boolean;
  /** Called once, a moment after the pack is cut. */
  onOpen: () => void;
  /** When true the pack is gone and `children` show. */
  opened: boolean;
  children?: React.ReactNode;
}) {
  const color = PACK_COLORS[print.color][1];
  const handle = useRef<SlashHandle>(null);
  const [cutAt, setCutAt] = useState(0);
  const [resetKey, setResetKey] = useState(0);
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  // If the caller could not open it after all (a failed request), put the pack back.
  useEffect(() => {
    if (!cutAt || opened || busy) return;
    const t = window.setTimeout(() => { setCutAt(0); setResetKey((k) => k + 1); }, 1600);
    return () => window.clearTimeout(t);
  }, [cutAt, opened, busy]);

  if (opened) return <div className="ripz-card-in">{children}</div>;
  return (
    <div className="flex flex-col items-center select-none">
      <SlashPack ref={handle} w={w} color={color} disabled={busy} resetKey={resetKey}
        art={(sheen) => <PrintedPack print={print} w={w} sheen={sheen} />}
        onCut={() => { setCutAt(Date.now()); timer.current = window.setTimeout(() => onOpen(), 560); }} />
      {hint && <p className="wf-readout text-[11px] font-bold text-accent ripz-hint mt-3">{hint}</p>}
      <button type="button" onClick={() => handle.current?.slash()} disabled={busy || !!cutAt}
        className="mt-3 h-12 px-7 rounded-2xl font-black text-black flex items-center gap-2 disabled:opacity-60 active:scale-95 transition-transform"
        style={{ background: color, boxShadow: `0 0 26px -6px ${color}` }}>
        {label}
      </button>
    </div>
  );
}
