'use client';

import { useRef, useState } from 'react';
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
}

const FORMATS = { story: { w: 360, h: 640, label: 'Story (9:16)' }, post: { w: 360, h: 450, label: 'Post (4:5)' } } as const;

/** The card itself: a fixed-size block exported at 3x (1080 px wide). */
function Card({ d, format, photoOk, onPhotoError }: { d: ShareData; format: keyof typeof FORMATS; photoOk: boolean; onPhotoError: () => void }) {
  const { w, h } = FORMATS[format]; const story = format === 'story';
  return (
    <div style={{ width: w, height: h, background: 'radial-gradient(420px 300px at 100% 0%, rgba(245,166,35,.28), transparent 62%), radial-gradient(380px 300px at 0% 100%, rgba(245,166,35,.2), transparent 60%), linear-gradient(180deg,#131316,#08080A)', color: '#fff', position: 'relative', overflow: 'hidden', fontFamily: 'Inter, system-ui, sans-serif' }}>
      {[[-70, 40, 190], [w - 120, 16, 190], [-90, h - 90, 220]].map(([x, y, len], i) => (
        <div key={i} style={{ position: 'absolute', left: x, top: y, width: len, height: 5, borderRadius: 4, transform: 'rotate(-38deg)', background: 'linear-gradient(90deg,transparent,#F5A623,#FFC45A)', opacity: 0.9 }} />
      ))}
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', padding: story ? '46px 24px 30px' : '24px 24px 20px', textAlign: 'center' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-wf.webp" alt="" style={{ height: story ? 26 : 22 }} />
        <div style={{ marginTop: story ? 26 : 10, fontSize: 10, fontWeight: 800, letterSpacing: '.28em', color: '#F5A623' }}>STRENGTH RANK</div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={badgeSrc(d.rank)} alt="" style={{ width: story ? 230 : 150, height: story ? 230 : 150, marginTop: story ? 10 : 2, filter: 'drop-shadow(0 14px 30px rgba(0,0,0,.6))' }} />
        <div style={{ fontFamily: 'Kanit, Inter, sans-serif', fontStyle: 'italic', fontWeight: 800, fontSize: story ? 44 : 34, lineHeight: 1, textTransform: 'uppercase', color: d.rankColor, marginTop: story ? 6 : 0 }}>{d.rankName}</div>
        <div style={{ fontSize: story ? 17 : 15, fontWeight: 800, marginTop: 6, textTransform: 'uppercase', letterSpacing: '.06em' }}>{d.lift}</div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: story ? 14 : 6 }}>
          <span style={{ fontSize: story ? 64 : 48, fontWeight: 900, lineHeight: 1 }}>{d.score}</span><span style={{ fontSize: 14, fontWeight: 700, color: '#8E8E98' }}>/ 1000</span>
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: story ? 16 : 10, width: '100%' }}>
          {[['Est. max', d.est], ['Bodyweight', d.bodyweight], ['Achieved', d.date]].filter(([, v]) => v).map(([k, v]) => (
            <div key={k} style={{ flex: 1, background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.1)', borderRadius: 12, padding: '8px 4px' }}>
              <div style={{ fontSize: 13, fontWeight: 800 }}>{v}</div><div style={{ fontSize: 9, color: '#A7A7B0', marginTop: 2 }}>{k}</div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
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
export function StrengthShare({ data }: { data: ShareData }) {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<keyof typeof FORMATS>('story');
  const [busy, setBusy] = useState(false);
  const [photoOk, setPhotoOk] = useState(true);
  const ref = useRef<HTMLDivElement>(null);

  const exportImage = async () => {
    if (!ref.current || busy) return;
    setBusy(true);
    try {
      // A profile photo on another host can block the export; retry without it.
      let blob = await toBlob(ref.current, { pixelRatio: 3, cacheBust: true }).catch(() => null);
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
      <button onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/10 text-xs font-bold text-white"><Share2 className="w-3.5 h-3.5" aria-hidden /> Share</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Share your rank">
        <div className="space-y-3">
          <div className="flex gap-2" role="tablist" aria-label="Image format">
            {(Object.keys(FORMATS) as Array<keyof typeof FORMATS>).map((k) => (
              <button key={k} role="tab" aria-selected={format === k} onClick={() => setFormat(k)} className={`flex-1 py-2 rounded-xl text-xs font-bold border ${format === k ? 'bg-accent text-black border-accent' : 'border-white/10 text-text-secondary'}`}>{FORMATS[k].label}</button>
            ))}
          </div>
          <div className="flex justify-center overflow-hidden rounded-2xl" style={{ height: FORMATS[format].h * 0.62 }}>
            <div style={{ transform: 'scale(.62)', transformOrigin: 'top center' }}>
              <div ref={ref}><Card d={data} format={format} photoOk={photoOk} onPhotoError={() => setPhotoOk(false)} /></div>
            </div>
          </div>
          <Button fullWidth loading={busy} onClick={exportImage}>Share or save image</Button>
        </div>
      </Modal>
    </>
  );
}
