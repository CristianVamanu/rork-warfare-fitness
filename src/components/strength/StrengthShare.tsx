'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Share2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { badgeSrc } from '@/lib/strength/client';

export interface ShareData {
  lift: string; score: number; rank: number; rankName: string; rankColor: string;
  /** Already formatted with its unit, or null when the lift has none. */
  est: string | null; bodyweight: string | null; date: string; name: string; photo: string | null;
  /** The set that earned it, e.g. "100 kg x 5" or "42 reps in one set". */
  set?: string | null;
  /** What this rank takes, e.g. "Apex starts at 75 reps". */
  need?: string | null;
  /** Challenge this was done in, with the member's score line. */
  challenge?: { title: string; score: string } | null;
}

const FORMATS = { story: { w: 1080, h: 1920, label: 'Story (9:16)' }, post: { w: 1080, h: 1350, label: 'Post (4:5)' } } as const;
type Format = keyof typeof FORMATS;

/** Loads an image fully before it is drawn. Resolves null when it cannot be used. */
function loadImage(src: string, cors = false): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

const SANS = 'Inter, -apple-system, "Helvetica Neue", Arial, sans-serif';
const DISPLAY = `Kanit, "Barlow Condensed", ${SANS}`;

/**
 * Paints the share card straight onto a canvas. Every image is loaded and
 * decoded first, so the saved file always has the logo and badge: the earlier
 * version turned page markup into an image, and iPhone Safari dropped the
 * pictures while doing it.
 */
async function drawCard(canvas: HTMLCanvasElement, d: ShareData, format: Format) {
  const { w, h } = FORMATS[format];
  const story = format === 'story';
  canvas.width = w; canvas.height = h;
  const c = canvas.getContext('2d');
  if (!c) return;
  await Promise.all([`italic 800 120px Kanit`, `800 40px Inter`, `900 160px Inter`].map((f) => document.fonts?.load(f).catch(() => null)));
  const [logo, badge, photo] = await Promise.all([loadImage('/brand/logo-wf.webp'), loadImage(badgeSrc(d.rank)), d.photo ? loadImage(d.photo, true) : Promise.resolve(null)]);

  // Background
  c.fillStyle = '#0C0C0F'; c.fillRect(0, 0, w, h);
  const glow = (x: number, y: number, r: number, a: number) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(245,166,35,${a})`); g.addColorStop(1, 'rgba(245,166,35,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); };
  glow(w, 0, 900, 0.30); glow(0, h, 820, 0.20);
  const streak = (x: number, y: number, len: number) => { c.save(); c.translate(x, y); c.rotate((-38 * Math.PI) / 180); const g = c.createLinearGradient(0, 0, len, 0); g.addColorStop(0, 'rgba(245,166,35,0)'); g.addColorStop(0.5, '#F5A623'); g.addColorStop(1, '#FFC45A'); c.fillStyle = g; c.beginPath(); c.roundRect(0, -7, len, 14, 7); c.fill(); c.restore(); };
  // The bottom-left streak stays in the corner: it ends left of the stat
  // boxes (x 72) and below them, so it never crosses a number.
  streak(-60, 190, 420); streak(w - 300, 230, 440); streak(-80, h - 10, 180);

  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  const text = (s: string, y: number, font: string, color: string, maxW = w - 120) => { c.font = font; c.fillStyle = color; c.fillText(s, w / 2, y, maxW); };
  const spaced = (s: string, y: number, font: string, color: string, gap: number) => {
    c.font = font; c.fillStyle = color; c.textAlign = 'left';
    const widths = [...s].map((ch) => c.measureText(ch).width); const total = widths.reduce((a, b) => a + b, 0) + gap * (s.length - 1);
    let x = (w - total) / 2; [...s].forEach((ch, i) => { c.fillText(ch, x, y); x += widths[i] + gap; }); c.textAlign = 'center';
  };

  // Positions: the story is the reference; the post packs the same blocks tighter.
  const k = story ? 1 : 0.72;
  let y = story ? 150 : 70;
  if (logo) { const lh = 84 * (story ? 1 : 0.85), lw = (logo.width / logo.height) * lh; c.drawImage(logo, (w - lw) / 2, y, lw, lh); y += lh; }
  y += 62 * k;
  spaced(d.challenge ? 'CHALLENGE' : 'STRENGTH RANK', y, `800 ${Math.round(30 * (story ? 1 : 0.9))}px ${SANS}`, '#F5A623', 9);
  if (d.challenge) { y += 58 * k + 8; text(d.challenge.title, y, `800 ${story ? 46 : 38}px ${SANS}`, '#FFFFFF'); }
  y += 26 * k;
  const bs = (d.challenge ? 560 : 640) * k;
  if (badge) { c.save(); c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 60; c.shadowOffsetY = 30; c.drawImage(badge, (w - bs) / 2, y, bs, bs); c.restore(); }
  y += bs + 96 * k;
  text(d.rankName.toUpperCase(), y, `italic 800 ${Math.round(132 * k)}px ${DISPLAY}`, d.rankColor);
  y += 78 * k;
  spaced(d.lift.toUpperCase(), y, `800 ${Math.round(50 * k)}px ${SANS}`, '#FFFFFF', 4);
  y += 190 * k;
  // Score with "/ 1000" beside it
  const sf = `900 ${Math.round(190 * k)}px ${SANS}`, tf = `700 ${Math.round(44 * k)}px ${SANS}`;
  c.font = sf; const sw = c.measureText(String(d.score)).width; c.font = tf; const tw = c.measureText('/ 1000').width;
  const x0 = (w - (sw + 18 + tw)) / 2;
  c.textAlign = 'left'; c.font = sf; c.fillStyle = '#FFFFFF'; c.fillText(String(d.score), x0, y);
  c.font = tf; c.fillStyle = '#8E8E98'; c.fillText('/ 1000', x0 + sw + 18, y); c.textAlign = 'center';
  const lines = [d.set, d.challenge?.score].filter(Boolean) as string[];
  lines.forEach((s, i) => { y += (i === 0 ? 74 : 60) * k; text(s, y, `800 ${Math.round((i === 0 ? 48 : 40) * k)}px ${SANS}`, i === 0 ? '#FFC45A' : '#FFFFFF'); });
  if (d.need) { y += 54 * k; text(d.need, y, `600 ${Math.round(32 * k)}px ${SANS}`, '#A7A7B0'); }

  // Stat boxes, then the footer pinned to the bottom
  const stats = ([['Est. max', d.est], ['Bodyweight', d.bodyweight], ['Achieved', d.date]] as const).filter(([, v]) => v);
  const footY = h - (story ? 96 : 60), boxH = 140 * k, boxY = Math.min(Math.max(y + 46 * k, footY - boxH - 150 * k), footY - boxH - 70 * k);
  const gap = 22, bw = (w - 144 - gap * (stats.length - 1)) / Math.max(1, stats.length);
  stats.forEach(([label, v], i) => {
    const bx = 72 + i * (bw + gap);
    c.fillStyle = 'rgba(255,255,255,.06)'; c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 2;
    c.beginPath(); c.roundRect(bx, boxY, bw, boxH, 30 * k); c.fill(); c.stroke();
    c.font = `800 ${Math.round(40 * k)}px ${SANS}`; c.fillStyle = '#FFFFFF'; c.fillText(String(v), bx + bw / 2, boxY + boxH * 0.48, bw - 24);
    c.font = `500 ${Math.round(27 * k)}px ${SANS}`; c.fillStyle = '#A7A7B0'; c.fillText(label, bx + bw / 2, boxY + boxH * 0.8, bw - 24);
  });
  const fs = Math.round(40 * (story ? 1 : 0.85)), r = 44 * (story ? 1 : 0.85);
  c.font = `700 ${fs}px ${SANS}`; const nw = c.measureText(d.name).width; c.font = `500 ${Math.round(fs * 0.82)}px ${SANS}`; const site = '· warfarefitness.com'; const sw2 = c.measureText(site).width;
  let fx = (w - (r * 2 + 22 + nw + 22 + sw2)) / 2;
  c.save(); c.beginPath(); c.arc(fx + r, footY - r * 0.35, r, 0, Math.PI * 2); c.closePath(); c.fillStyle = '#2A2A30'; c.fill(); c.clip();
  if (photo) { const s = Math.min(photo.width, photo.height); c.drawImage(photo, (photo.width - s) / 2, (photo.height - s) / 2, s, s, fx, footY - r * 1.35, r * 2, r * 2); }
  else { c.font = `800 ${Math.round(r)}px ${SANS}`; c.fillStyle = '#FFFFFF'; c.textAlign = 'center'; c.fillText(d.name.slice(0, 1).toUpperCase(), fx + r, footY); }
  c.restore();
  c.beginPath(); c.arc(fx + r, footY - r * 0.35, r, 0, Math.PI * 2); c.strokeStyle = '#F5A623'; c.lineWidth = 5; c.stroke();
  fx += r * 2 + 22; c.textAlign = 'left';
  c.font = `700 ${fs}px ${SANS}`; c.fillStyle = '#FFFFFF'; c.fillText(d.name, fx, footY);
  c.font = `500 ${Math.round(fs * 0.82)}px ${SANS}`; c.fillStyle = '#8E8E98'; c.fillText(site, fx + nw + 22, footY);
}

const toBlob = (canvas: HTMLCanvasElement) => new Promise<Blob | null>((ok) => { try { canvas.toBlob(ok, 'image/png'); } catch { ok(null); } });

/** Share button plus the picker: story or post format, then share or save the image. */
export function StrengthShare({ data, label = 'Share' }: { data: ShareData; label?: string }) {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<Format>('story');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  const paint = useCallback(async (d: ShareData) => {
    if (!canvas.current) return false;
    await drawCard(canvas.current, d, format);
    return true;
  }, [format]);

  // The modal mounts its content a tick after opening, so wait for the canvas.
  useEffect(() => {
    if (!open) return;
    let alive = true; setReady(false);
    const go = async () => { for (let i = 0; i < 20 && alive && !canvas.current; i++) await new Promise((r) => setTimeout(r, 50)); if (alive && (await paint(data))) setReady(true); };
    void go();
    return () => { alive = false; };
  }, [open, paint, data]);

  const exportImage = async () => {
    if (!canvas.current || busy) return;
    setBusy(true);
    try {
      let blob = await toBlob(canvas.current);
      // A profile photo from another host can lock the canvas: repaint without it.
      if (!blob) { await paint({ ...data, photo: null }); blob = await toBlob(canvas.current); }
      if (!blob) { toast.error('Could not create the image. Try again.'); return; }
      const file = new File([blob], `warfare-${data.lift.toLowerCase().replace(/\W+/g, '-')}-${data.rankName.toLowerCase()}.png`, { type: 'image/png' });
      if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], text: `${data.rankName} in ${data.lift} on Warfare Fitness` }); return; }
        catch (e) { if (e instanceof Error && e.name === 'AbortError') return; }
      }
      const url = URL.createObjectURL(blob); const a = document.createElement('a');
      a.href = url; a.download = file.name; a.click(); URL.revokeObjectURL(url);
      toast.success('Image saved');
    } finally { setBusy(false); }
  };

  return (
    <>
      <button onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/10 text-xs font-bold text-white"><Share2 className="w-3.5 h-3.5" aria-hidden /> {label}</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Share your rank">
        <div className="space-y-3">
          <div className="flex gap-2" role="tablist" aria-label="Image format">
            {(Object.keys(FORMATS) as Format[]).map((f) => (
              <button key={f} role="tab" aria-selected={format === f} onClick={() => setFormat(f)} className={`flex-1 py-2 rounded-xl text-xs font-bold border ${format === f ? 'bg-accent text-black border-accent' : 'border-white/10 text-text-secondary'}`}>{FORMATS[f].label}</button>
            ))}
          </div>
          <canvas ref={canvas} role="img" aria-label={`${data.rankName} in ${data.lift}, rating ${data.score} of 1000`} className="block mx-auto rounded-2xl" style={{ height: format === 'story' ? 400 : 290, width: 'auto', maxWidth: '100%', background: '#0C0C0F' }} />
          <Button fullWidth loading={busy} disabled={!ready} onClick={exportImage}>Share or save image</Button>
        </div>
      </Modal>
    </>
  );
}
