'use client';
export const dynamic = 'force-dynamic';

/**
 * Admin → Strength ranks: data volume per lift, rank distribution, the
 * scoring standards (edit, preview against current members, publish as a new
 * version, roll back), and lifts held for review.
 */
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import toast from 'react-hot-toast';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { strengthCall, badgeSrc } from '@/lib/strength/client';
import { getExerciseVideos } from '@/lib/firestore';
import { DemoPicker, type LibraryClip } from '@/components/strength/DemoPicker';
import type { StrengthConfig } from '@/lib/strength/engine';

interface Overview {
  config: StrengthConfig; problems: string[];
  totals: { lifters: number; sets: number; rankedLifts: number; onLeaderboards: number };
  lifts: Array<{ id: string; name: string; enabled: boolean; sets: number; lifters: number; status: string; score: Record<string, number | null>; bodyweight: Record<string, number | null> }>;
  distribution: number[];
  flags: Array<{ id: string; uid: string; name?: string; exerciseId: string; kind: string; detail: string; score: number; at: number }>;
  versions: Array<{ version: number; note: string; publishedAt: string | null }>;
  demos: Record<string, { videoUrl: string; name: string } | null>;
  rerate: RerateState | null;
}
interface RerateState { version: number; done: boolean; users: number; ratings: number; changed: number }
interface Preview { ratings: number; changed: number; before: number[]; after: number[]; truncated: boolean }

const STATUS: Record<string, string> = { seed: 'Starting standard (under the experimental threshold)', experimental: 'Experimental', provisional: 'Provisional', eligible: 'Enough data to calibrate' };
const num = 'w-full rounded-lg bg-surface-elevated border border-white/10 px-2 py-1.5 text-sm text-white';

export default function AdminStrengthPage() {
  const router = useRouter();
  const [data, setData] = useState<Overview | null>(null);
  const [cfg, setCfg] = useState<StrengthConfig | null>(null);
  const [preview, setPreview] = useState<{ problems: string[]; preview: Preview | null } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [library, setLibrary] = useState<LibraryClip[]>([]);
  useEffect(() => { getExerciseVideos({ fresh: true }).then((v) => setLibrary(v.map((x) => ({ name: x.name, videoUrl: x.videoUrl, thumbnailUrl: x.thumbnailUrl, aliases: x.aliases })).filter((x) => x.videoUrl).sort((a, b) => a.name.localeCompare(b.name)))).catch(() => {}); }, []);
  const [tab, setTab] = useState<'overview' | 'demos' | 'standards' | 'review'>('overview');

  const load = useCallback(async () => {
    try { const d = await strengthCall<Overview>('/api/admin/strength'); setData(d); setCfg(structuredClone(d.config)); setPreview(null); }
    catch (e) { toast.error((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const post = async (label: string, body: Record<string, unknown>) => {
    setBusy(label);
    try { const r = await strengthCall<Record<string, unknown>>('/api/admin/strength', { method: 'POST', body: JSON.stringify(body) }); return r; }
    catch (e) { toast.error((e as Error).message); return null; }
    finally { setBusy(''); }
  };
  /** Publish and rollback re-rate members in steps; keep going until every member is done. */
  const finishRerate = async (first: RerateState | undefined) => {
    let r = first;
    while (r && !r.done) {
      setBusy('rerate');
      toast.loading(`Re-rating members: ${r.users} done`, { id: 'rerate' });
      const next = await post('rerate', { action: 'rerate' });
      if (!next) { toast.dismiss('rerate'); return false; }
      r = next.result as RerateState;
    }
    toast.dismiss('rerate');
    return true;
  };
  const edit = (fn: (c: StrengthConfig) => void) => { if (!cfg) return; const c = structuredClone(cfg); fn(c); setCfg(c); setPreview(null); };
  const dirty = !!data && !!cfg && JSON.stringify(cfg) !== JSON.stringify(data.config);

  if (!data || !cfg) return <div className="max-w-3xl mx-auto px-4 py-6 space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>;
  const maxDist = Math.max(1, ...data.distribution);

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-5">
      <button onClick={() => router.push('/admin')} className="flex items-center gap-1 text-sm text-text-secondary hover:text-white"><ChevronLeft className="w-4 h-4" /> Admin</button>
      <div>
        <h1 className="text-2xl font-extrabold text-white">Strength ranks</h1>
        <p className="text-sm text-text-secondary mt-1">Standards version {data.config.version}, published {data.config.calibratedAt}. {data.config.note}</p>
      </div>

      <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-1" role="tablist" aria-label="Strength ranks sections">
        {([['overview', 'Overview'], ['demos', 'Demo videos'], ['standards', 'Standards'], ['review', `Review${data.flags.length ? ` (${data.flags.length})` : ''}`]] as const).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`shrink-0 px-4 py-2 rounded-full text-sm font-bold border ${tab === k ? 'bg-accent text-black border-accent' : 'border-white/10 text-text-secondary'}`}>{label}</button>
        ))}
      </div>

      {tab === 'overview' && (<>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {[[data.totals.lifters, 'Rated lifters'], [data.totals.sets, 'Qualifying sets'], [data.totals.rankedLifts, 'Ranked lifts'], [data.totals.onLeaderboards, 'On leaderboards']].map(([v, l]) => (
          <Card key={String(l)} className="p-3.5"><p className="text-2xl font-black text-white tabular-nums">{Number(v).toLocaleString()}</p><p className="text-xs text-text-secondary">{l}</p></Card>
        ))}
      </div>
      </>)}

      {tab === 'overview' && (<>
      <section>
        <h2 className="text-sm font-bold text-white mb-2">Rank distribution (best rating per lift)</h2>
        <Card className="p-4 space-y-1.5">
          {data.config.ranks.map((r, i) => (
            <div key={r.key} className="flex items-center gap-2 text-xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={badgeSrc(i, true)} alt="" className="w-6 h-6" />
              <span className="w-20 text-text-secondary">{r.name}</span>
              <div className="flex-1 h-3 rounded bg-white/5 overflow-hidden"><div className="h-full bg-accent" style={{ width: `${(data.distribution[i] / maxDist) * 100}%` }} /></div>
              <span className="w-10 text-right text-white tabular-nums">{data.distribution[i]}</span>
            </div>
          ))}
        </Card>
      </section>
      </>)}

      {tab === 'overview' && (<>
      <section>
        <h2 className="text-sm font-bold text-white mb-2">Data per lift</h2>
        <Card className="p-0 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead><tr className="text-text-tertiary">{['Lift', 'Sets', 'Lifters', 'Score p10 / p50 / p90', 'Bodyweight p10 / p50 / p90', 'Status'].map((h) => <th key={h} className="px-3 py-2 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
            <tbody>
              {data.lifts.map((l) => (
                <tr key={l.id} className="border-t border-white/5 text-white">
                  <td className="px-3 py-2 font-bold whitespace-nowrap">{l.name}{!l.enabled && <span className="text-text-tertiary font-normal"> (off)</span>}</td>
                  <td className="px-3 py-2 tabular-nums">{l.sets.toLocaleString()}</td>
                  <td className="px-3 py-2 tabular-nums">{l.lifters.toLocaleString()}</td>
                  <td className="px-3 py-2 tabular-nums whitespace-nowrap">{l.lifters ? `${l.score.p10} / ${l.score.p50} / ${l.score.p90}` : 'No data'}</td>
                  <td className="px-3 py-2 tabular-nums whitespace-nowrap">{l.bodyweight.p50 ? `${Math.round(l.bodyweight.p10!)} / ${Math.round(l.bodyweight.p50)} / ${Math.round(l.bodyweight.p90!)} kg` : 'No data'}</td>
                  <td className="px-3 py-2 text-text-secondary">{STATUS[l.status] ?? l.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>
      </>)}

      {tab === 'review' && (<>
      <section>
        <h2 className="text-sm font-bold text-white mb-2">Held for review ({data.flags.length})</h2>
        {data.flags.length === 0 ? <Card className="p-4 text-sm text-text-secondary">Nothing waiting. Lifts far above the top standard, and very large jumps, show up here.</Card> : data.flags.map((f) => (
          <Card key={f.id} className="p-4 mb-2">
            <p className="text-sm font-bold text-white">{f.name ?? f.uid} · {data.config.exercises[f.exerciseId]?.name ?? f.exerciseId}</p>
            <p className="text-xs text-text-secondary mt-0.5">{f.kind === 'jump' ? 'Large jump' : 'Above the top standard'}: {f.detail}. {new Date(f.at).toLocaleString()}</p>
            <div className="flex gap-2 mt-3">
              <Button size="sm" loading={busy === f.id + 'c'} onClick={async () => { if (await post(f.id + 'c', { action: 'flag', id: f.id, clear: true })) { toast.success('Cleared'); void load(); } }}>{f.kind === 'jump' ? 'Genuine: put back on boards' : 'Dismiss'}</Button>
              {f.kind === 'jump' && <Button size="sm" variant="danger" loading={busy === f.id + 'u'} onClick={async () => { if (await post(f.id + 'u', { action: 'flag', id: f.id, clear: false })) { toast.success('Suspended from boards'); void load(); } }}>Not genuine: keep off boards</Button>}
            </div>
          </Card>
        ))}
      </section>
      </>)}

      {tab === 'demos' && (<>
      <section>
        <DemoPicker lifts={Object.values(data.config.exercises)} demos={data.demos ?? {}} library={library} busy={busy}
          onSave={async (liftId, clip) => { if (await post('demo' + liftId, { action: 'demo', exerciseId: liftId, videoUrl: clip?.videoUrl ?? null, name: clip?.name ?? null })) { toast.success(clip ? `Saved: ${clip.name}` : 'Back to automatic'); void load(); } }} />
      </section>
      </>)}

      {tab === 'standards' && (<>
      <section>
        <h2 className="text-sm font-bold text-white mb-2">Ranks</h2>
        <Card className="p-4 space-y-2">
          {cfg.ranks.map((r, i) => (
            <div key={r.key} className="grid grid-cols-[2rem_1fr_5rem] gap-2 items-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={badgeSrc(i, true)} alt="" className="w-8 h-8" />
              <input aria-label={`Rank ${i + 1} name`} className={num} value={r.name} maxLength={20} onChange={(e) => edit((c) => { c.ranks[i].name = e.target.value; })} />
              <input aria-label={`Rank ${i + 1} minimum score`} className={num} type="number" value={r.min} disabled={i === 0} onChange={(e) => edit((c) => { c.ranks[i].min = Number(e.target.value); })} />
            </div>
          ))}
          <p className="text-[11px] text-text-tertiary">Badge art is fixed to the rank position (1 to 9). Renaming a rank changes its name everywhere in the app; the lettering on the badge render stays as designed.</p>
        </Card>
      </section>
      </>)}

      {tab === 'standards' && (<>
      <section>
        <h2 className="text-sm font-bold text-white mb-2">Standards per lift</h2>
        <Card className="p-4 space-y-4">
          <p className="text-xs text-text-secondary">Two anchors per lift and sex: where Bronze starts (score 200) and where Apex starts (score 900). Barbell lifts: estimated one-rep max as a multiple of bodyweight for the reference lifter ({cfg.refBw.male} kg man, {cfg.refBw.female} kg woman). Pull-up, chin-up, dip: total load over bodyweight. Push-up: reps.</p>
          {Object.values(cfg.exercises).map((m) => (
            <div key={m.id} className="border-t border-white/5 pt-3">
              <label className="flex items-center justify-between text-sm font-bold text-white">{m.name}
                <span className="flex items-center gap-2 text-xs font-normal text-text-secondary">Ranked <input type="checkbox" checked={m.enabled} onChange={(e) => edit((c) => { c.exercises[m.id].enabled = e.target.checked; })} className="w-4 h-4 accent-accent" /></span>
              </label>
              <div className="grid grid-cols-4 gap-2 mt-2">
                {(['male', 'female'] as const).flatMap((sex) => (['a200', 'a900'] as const).map((k) => (
                  <label key={sex + k} className="text-[11px] text-text-secondary">{sex === 'male' ? 'Men' : 'Women'} {k === 'a200' ? 'Bronze' : 'Apex'}
                    <input className={num} type="number" step="0.05" value={m.anchors[sex][k]} onChange={(e) => edit((c) => { c.exercises[m.id].anchors[sex][k] = Number(e.target.value); })} />
                  </label>
                )))}
              </div>
            </div>
          ))}
          <div className="border-t border-white/5 pt-3 grid grid-cols-3 gap-2">
            {(['experimental', 'provisional', 'reliable'] as const).map((k) => (
              <label key={k} className="text-[11px] text-text-secondary">Sets for &quot;{k}&quot;
                <input className={num} type="number" value={cfg.sample[k]} onChange={(e) => edit((c) => { c.sample[k] = Number(e.target.value); })} />
              </label>
            ))}
          </div>
          <label className="block text-[11px] text-text-secondary">Lifts needed for an overall rank
            <input className={num} type="number" min={2} max={6} value={cfg.overallMinExercises} onChange={(e) => edit((c) => { c.overallMinExercises = Number(e.target.value); })} />
          </label>
        </Card>
      </section>
      </>)}

      {data.rerate && (
        <Card className="p-4 border-accent/40">
          <p className="text-sm font-bold text-white">Re-rating for version {data.rerate.version} is not finished</p>
          <p className="text-xs text-text-secondary mt-1">{data.rerate.users} members done so far. Members not reached yet still show their rating under the previous standard.</p>
          <Button size="sm" className="mt-3" loading={busy === 'rerate'} onClick={async () => { if (await finishRerate(data.rerate!)) toast.success('Re-rating finished'); void load(); }}>Resume</Button>
        </Card>
      )}

      {dirty && tab === 'standards' && (
        <Card className="p-4 border-accent/40 sticky bottom-4">
          <p className="text-sm font-bold text-white">Unpublished changes</p>
          {preview?.problems.length ? <ul className="text-xs text-danger mt-1 list-disc pl-4">{preview.problems.map((p) => <li key={p}>{p}</li>)}</ul> : null}
          {preview?.preview && (
            <div className="mt-2 text-xs text-text-secondary">
              <p>{preview.preview.changed} of {preview.preview.ratings} current ratings would change. Past sets keep the version they were rated with.</p>
              <p className="mt-1 tabular-nums">{cfg.ranks.map((r, i) => `${r.name} ${preview.preview!.before[i]}→${preview.preview!.after[i]}`).join(' · ')}</p>
            </div>
          )}
          <input className={`${num} mt-3`} placeholder="What changed and why (shown with the version)" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-2 mt-3">
            <Button size="sm" variant="ghost" onClick={() => { setCfg(structuredClone(data.config)); setPreview(null); }}>Discard</Button>
            <Button size="sm" variant="ghost" loading={busy === 'preview'} onClick={async () => { const r = await post('preview', { action: 'preview', config: cfg }); if (r) setPreview(r as never); }}>Preview</Button>
            <Button size="sm" loading={busy === 'publish'} disabled={!preview?.preview || !note.trim()} onClick={async () => { const r = await post('publish', { action: 'publish', config: cfg, note }); if (r) { const ok = await finishRerate(r.result as RerateState); toast.success(ok ? `Version ${r.version} published` : `Version ${r.version} published. Re-rating stopped part-way: resume it from this page.`); setNote(''); void load(); } }}>Publish new version</Button>
          </div>
          {!preview?.preview && <p className="text-[11px] text-text-tertiary mt-2">Preview first: it checks the standards are consistent (a heavier lift never scores lower) and shows who moves.</p>}
        </Card>
      )}

      {tab === 'overview' && (<>
      <section>
        <h2 className="text-sm font-bold text-white mb-2">Version history</h2>
        <Card className="p-4 space-y-2">
          {data.versions.length === 0 && <p className="text-sm text-text-secondary">Version {data.config.version} is the built-in starting standard. Published versions appear here.</p>}
          {data.versions.map((v) => (
            <div key={v.version} className="flex items-center gap-3 text-sm">
              <span className="font-black text-white w-8">v{v.version}</span>
              <span className="flex-1 min-w-0 text-text-secondary truncate">{v.note || 'No note'}{v.publishedAt ? ` · ${String(v.publishedAt).slice(0, 10)}` : ''}</span>
              {v.version !== data.config.version && <Button size="sm" variant="ghost" loading={busy === 'rb' + v.version} onClick={async () => { if (!window.confirm(`Republish version ${v.version} as a new version? Current ratings are re-rated.`)) return; const r = await post('rb' + v.version, { action: 'rollback', version: v.version }); if (r) { const ok = await finishRerate(r.result as RerateState); toast.success(ok ? 'Rolled back' : 'Rolled back. Re-rating stopped part-way: resume it from this page.'); void load(); } }}>Roll back to this</Button>}
            </div>
          ))}
        </Card>
      </section>
      </>)}
    </div>
  );
}
