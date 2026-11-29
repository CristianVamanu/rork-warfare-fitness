'use client';

import { useEffect, useRef, useState } from 'react';
import { toBlob } from 'html-to-image';
import toast from 'react-hot-toast';
import { Share2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { badgeSrc } from '@/lib/strength/client';

export interface ShareData {
  lift: string; score: number; rank: number; rankName: string; rankColor: string;
  /** Already formatted with its unit, or null when the lift has none. */
  est: string | null; bodyweight: string | null; date: string; name: string; photo: string | null;
  /** The set that earned it, e.g. "100 kg x 5" or "42 reps". */
  set?: string | null;
  /** Challenge this was done in, with the member's score line. */
  challenge?: { title: string; score: string } | null;
}

const FORMATS = { story: { w: 360, h: 640, label: 'Story (9:16)' }, post: { w: 360, h: 450, label: 'Post (4:5)' } } as const;

/** The card itself: a fixed-size block exported at 3x (1080 px wide). */
function Card({ d, format, photoOk, onPhotoError, logo, badge }: { d: ShareData; format: keyof typeof FORMATS; photoOk: boolean; onPhotoError: () => void; logo: string; badge: string }) {
  const { w, h } = FORMATS[format]; const story = format === 'story';
  return (
    <div style={{ width: w, height: h, background: 'radial-gradient(420px 300px at 100% 0%, rgba(245,166,35,.28), transparent 62%), radial-gradient(380px 300px at 0% 100%, rgba(245,166,35,.2), transparent 60%), linear-gradient(180deg,#131316,#08080A)', color: '#fff', position: 'relative', overflow: 'hidden', fontFamily: 'Inter, system-ui, sans-serif' }}>
      {[[-70, 40, 190], [w - 120, 16, 190], [-90, h - 90, 220]].map(([x, y, len], i) => (
        <div key={i} style={{ position: 'absolute', left: x, top: y, width: len, height: 5, borderRadius: 4, transform: 'rotate(-38deg)', background: 'linear-gradient(90deg,transparent,#F5A623,#FFC45A)', opacity: 0.9 }} />
      ))}
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', padding: story ? '46px 24px 30px' : '24px 24px 20px', textAlign: 'center' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} alt="" style={{ height: story ? 26 : 22 }} />
        <div style={{ marginTop: story ? 22 : 8, fontSize: 10, fontWeight: 800, letterSpacing: '.28em', color: '#F5A623' }}>{d.challenge ? 'CHALLENGE' : 'STRENGTH RANK'}</div>
        {d.challenge && <div style={{ marginTop: 4, fontSize: story ? 15 : 13, fontWeight: 800, lineHeight: 1.2 }}>{d.challenge.title}</div>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={badge} alt="" style={{ width: story ? (d.challenge ? 190 : 220) : 140, height: story ? (d.challenge ? 190 : 220) : 140, marginTop: story ? 8 : 2, filter: 'drop-shadow(0 14px 30px rgba(0,0,0,.6))' }} />
        <div style={{ fontFamily: 'Kanit, Inter, sans-serif', fontStyle: 'italic', fontWeight: 800, fontSize: story ? 44 : 34, lineHeight: 1, textTransform: 'uppercase', color: d.rankColor, marginTop: story ? 6 : 0 }}>{d.rankName}</div>
        <div style={{ fontSize: story ? 17 : 15, fontWeight: 800, marginTop: 6, textTransform: 'uppercase', letterSpacing: '.06em' }}>{d.lift}</div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: story ? 14 : 6 }}>
          <span style={{ fontSize: story ? 64 : 48, fontWeight: 900, lineHeight: 1 }}>{d.score}</span><span style={{ fontSize: 14, fontWeight: 700, color: '#8E8E98' }}>/ 1000</span>
        </div>
        {(d.set || d.challenge) && <div style={{ marginTop: story ? 8 : 4, fontSize: story ? 15 : 13, fontWeight: 800, color: '#FFC45A' }}>{d.challenge ? d.challenge.score : d.set}</div>}
        <div style={{ display: 'flex', gap: 8, marginTop: story ? 14 : 8, width: '100%' }}>
          {[['Best set', d.challenge ? d.set : null], ['Est. max', d.est], ['Bodyweight', d.bodyweight], ['Achieved', d.date]].filter(([, v]) => v).map(([k, v]) => (
            <div key={k} style={{ flex: 1, background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.1)', borderRadius: 12, padding: '8px 4px' }}>
              <div style={{ fontSize: 13, fontWeight: 800 }}>{v}</div><div style={{ fontSize: 9, color: '#A7A7B0', marginTop: 2 }}>{k}</div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 'auto', paddingTop: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
          {d.photo && photoOk
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={d.photo} crossOrigin="anonymous" alt="" onError={onPhotoError} style={{ width: 30, height: 30, borderRadius: 999, objectFit: 'cover', border: '2px solid #F5A623' }} />
            : <span style={{ width: 30, height: 30, borderRadius: 999, background: '#2A2A30', border: '2px solid #F5A623', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 800 }}>{d.name.slice(0, 1).toUpperCase()}</span>}
          <span style={{ fontSize: 13, fontWeight: 700 }}>{d.name}</span>
          <span style={{ fontSize: 11, color: '#8E8E98' }}>· warfarefitness.com</span>
        </div>
      </div>
    </div>
  );
}

/** Share button plus the picker: story or post format, then share or save the image. */
export function StrengthShare({ data, label = 'Share' }: { data: ShareData; label?: string }) {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<keyof typeof FORMATS>('story');
  const [busy, setBusy] = useState(false);
  const [photoOk, setPhotoOk] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  // The logo and badge are inlined as data before export. iPhone Safari
  // leaves out images it has to fetch while drawing, which is why a saved
  // card used to come out with no logo and no badge.
  const [inline, setInline] = useState<{ logo: string; badge: string } | null>(null);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const asData = (url: string) => fetch(url).then((r) => r.blob()).then((b) => new Promise<string>((ok, bad) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = bad; f.readAsDataURL(b); }));
    Promise.all([asData('/brand/logo-wf.webp'), asData(badgeSrc(data.rank))]).then(([logo, badge]) => { if (alive) setInline({ logo, badge }); }).catch(() => { if (alive) setInline({ logo: '/brand/logo-wf.webp', badge: badgeSrc(data.rank) }); });
    return () => { alive = false; };
  }, [open, data.rank]);

  const exportImage = async () => {
    if (!ref.current || busy) return;
    setBusy(true);
    try {
      // A profile photo on another host can block the export; retry without it.
      // Drawn twice: the first pass warms Safari's image decode, the second is kept.
      await toBlob(ref.current, { pixelRatio: 1 }).catch(() => null);
      let blob = await toBlob(ref.current, { pixelRatio: 3 }).catch(() => null);
      if (!blob && photoOk) { setPhotoOk(false); await new Promise((r) => setTimeout(r, 60)); blob = await toBlob(ref.current, { pixelRatio: 3 }).catch(() => null); }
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
            {(Object.keys(FORMATS) as Array<keyof typeof FORMATS>).map((k) => (
              <button key={k} role="tab" aria-selected={format === k} onClick={() => setFormat(k)} className={`flex-1 py-2 rounded-xl text-xs font-bold border ${format === k ? 'bg-accent text-black border-accent' : 'border-white/10 text-text-secondary'}`}>{FORMATS[k].label}</button>
            ))}
          </div>
          <div className="flex justify-center overflow-hidden rounded-2xl" style={{ height: FORMATS[format].h * 0.62 }}>
            <div style={{ transform: 'scale(.62)', transformOrigin: 'top center' }}>
              <div ref={ref}>{inline && <Card d={data} format={format} photoOk={photoOk} onPhotoError={() => setPhotoOk(false)} logo={inline.logo} badge={inline.badge} />}</div>
            </div>
          </div>
          <Button fullWidth loading={busy} disabled={!inline} onClick={exportImage}>Share or save image</Button>
        </div>
      </Modal>
    </>
  );
}
