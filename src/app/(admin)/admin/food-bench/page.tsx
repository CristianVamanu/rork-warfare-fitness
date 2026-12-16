'use client';
export const dynamic = 'force-dynamic';

/**
 * Admin · Food analyser comparison.
 *
 * Pick a food photo and see how each model setting answers it and how long it
 * takes, side by side. Use it with the photos that went wrong (the water
 * bottle, the pretzels) to choose the fastest setting that still gets them right.
 */
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, Loader2, Camera } from 'lucide-react';
import { getIdToken } from 'firebase/auth';
import toast from 'react-hot-toast';
import { useAuth } from '@/contexts/AuthContext';
import { Card } from '@/components/ui/Card';

interface Row { label: string; model: string; ms: number; ok: boolean; name: string; portion: string; calories: number; labelRead: boolean; barcode: string }

/** The same downscale the member page uses: longest side 1024, JPEG. */
async function toJpegBase64(file: File): Promise<{ dataUrl: string; base64: string }> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  const dataUrl = c.toDataURL('image/jpeg', 0.75);
  return { dataUrl, base64: dataUrl.split(',')[1] };
}

export default function FoodBenchPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [preview, setPreview] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (file: File) => {
    if (!user) return;
    setBusy(true); setRows(null);
    try {
      const { dataUrl, base64 } = await toJpegBase64(file);
      setPreview(dataUrl);
      const token = await getIdToken(user);
      const res = await fetch('/api/admin/food-bench', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ base64Image: base64 }), signal: AbortSignal.timeout(60_000) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setRows(data.results);
    } catch (e) { toast.error((e as Error)?.message || 'Comparison failed'); }
    finally { setBusy(false); }
  };

  const fastest = rows ? Math.min(...rows.filter((r) => r.ok).map((r) => r.ms)) : 0;
  return (
    <div className="max-w-2xl mx-auto px-4 py-6 space-y-4">
      <button onClick={() => router.back()} className="flex items-center gap-1 text-sm text-text-secondary"><ChevronLeft className="w-4 h-4" /> Back</button>
      <h1 className="text-2xl font-black text-white">Food analyser comparison</h1>
      <p className="text-sm text-text-secondary">Choose a photo. Each model setting analyses it at the same time; you see what each one said and how long it took. Nothing is saved or logged to a member.</p>
      <label className="flex items-center justify-center gap-2 rounded-xl py-3 font-bold text-black cursor-pointer" style={{ background: 'var(--accent)' }}>
        {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Camera className="w-5 h-5" />} {busy ? 'Comparing…' : 'Choose a photo'}
        <input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void run(f); }} />
      </label>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {preview && <img src={preview} alt="The photo being compared" className="w-full max-h-64 object-contain rounded-xl border border-white/10" />}
      {rows && rows.map((r) => (
        <Card key={r.label} className="p-4" data-testid="bench-row">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-bold text-white">{r.label}</p>
            <p className="text-lg font-black tabular-nums" style={{ color: r.ok && r.ms === fastest ? '#34c98a' : 'var(--accent)' }}>{(r.ms / 1000).toFixed(1)} s</p>
          </div>
          {r.ok ? (
            <>
              <p className="text-base text-white mt-1">{r.name}</p>
              <p className="text-xs text-text-secondary mt-0.5">{r.portion}{r.portion ? ' · ' : ''}{r.calories} kcal{r.labelRead ? ' · read from label' : ''}{r.barcode ? ` · barcode ${r.barcode}` : ''}</p>
            </>
          ) : <p className="text-sm mt-1" style={{ color: '#ff4d2e' }}>Failed: {r.name}</p>}
        </Card>
      ))}
    </div>
  );
}
