'use client';
export const dynamic = 'force-dynamic';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { getTeam, type TeamClient } from '@/lib/strength/client';
import { RankBadge } from '@/components/strength/StrengthBits';

export default function StrengthTeamPage() {
  const [data, setData] = useState<Awaited<ReturnType<typeof getTeam>> | null>(null);
  const [error, setError] = useState('');
  const [lift, setLift] = useState('overall');
  const [sort, setSort] = useState<'score' | 'gain30' | 'gain90'>('score');

  useEffect(() => { getTeam().then(setData).catch((e) => setError((e as Error).message)); }, []);
  const router = useRouter();
  // Members never see a "trainers only" page: they go to their own strength page.
  useEffect(() => { if (error === 'Trainers only') router.replace('/strength'); }, [error, router]);

  const rows = useMemo(() => {
    if (!data) return [];
    const val = (c: TeamClient) => {
      if (lift === 'overall') return { score: c.overall, rank: c.overallRank, gain30: null as number | null, gain90: null as number | null, record: false };
      const l = c.lifts.find((x) => x.exerciseId === lift);
      return l ? { score: l.score, rank: l.rank, gain30: l.gain30, gain90: l.gain90, record: l.recordIn30 } : { score: null, rank: null, gain30: null, gain90: null, record: false };
    };
    return data.clients.map((c) => ({ c, v: val(c) })).sort((a, b) => (b.v[sort] ?? -1) - (a.v[sort] ?? -1));
  }, [data, lift, sort]);

  const records = data?.clients.flatMap((c) => c.lifts.filter((l) => l.recordIn30).map((l) => ({ name: c.name, lift: data.lifts.find((x) => x.id === l.exerciseId)?.name ?? l.exerciseId, score: l.score, at: l.bestAt }))).sort((a, b) => b.at - a.at) ?? [];

  return (
    <div className="min-h-screen pb-28">
      <Header title="Team strength" showBack />
      <div className="px-4 py-5 space-y-4 max-w-3xl mx-auto">
        {error && error !== 'Trainers only' && <Card className="p-5 text-sm text-text-secondary">{error}</Card>}
        {!data && !error && <div className="h-40 rounded-2xl bg-surface-elevated animate-pulse" />}
        {data && (
          <>
            <Card className="p-4">
              <p className="text-sm text-text-secondary">Your {data.clients.length} {data.clients.length === 1 ? 'client' : 'clients'}. Only members assigned to you appear here.</p>
              <div className="grid grid-cols-2 gap-2 mt-3">
                <label className="text-xs text-text-secondary">Lift
                  <select value={lift} onChange={(e) => { setLift(e.target.value); if (e.target.value === 'overall') setSort('score'); }} className="mt-1 w-full rounded-xl bg-surface-elevated border border-white/10 px-3 py-2.5 text-sm text-white">
                    <option value="overall">Overall strength</option>
                    {data.lifts.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </label>
                <label className="text-xs text-text-secondary">Order by
                  <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} disabled={lift === 'overall'} className="mt-1 w-full rounded-xl bg-surface-elevated border border-white/10 px-3 py-2.5 text-sm text-white disabled:opacity-50">
                    <option value="score">Rating</option><option value="gain30">Gain, 30 days</option><option value="gain90">Gain, 90 days</option>
                  </select>
                </label>
              </div>
              <Link href="/coach/challenges" className="inline-block mt-3 text-sm font-bold text-accent">Create a private team competition</Link>
            </Card>

            {data.clients.length === 0 ? <Card className="p-5 text-sm text-text-secondary">No clients are assigned to you yet.</Card> : (
              <Card className="p-0 overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead><tr className="text-text-tertiary">{['#', 'Client', 'Rank', 'Rating', '30 days', '90 days'].map((h) => <th key={h} className="px-3 py-2 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
                  <tbody>
                    {rows.map(({ c, v }, i) => (
                      <tr key={c.uid} className="border-t border-white/5 text-white">
                        <td className="px-3 py-2 text-text-secondary tabular-nums">{v.score === null ? '' : i + 1}</td>
                        <td className="px-3 py-2 font-bold whitespace-nowrap">{c.name}{v.record && <span className="ml-1.5 text-[10px] font-black text-accent uppercase">New record</span>}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{v.rank !== null ? <span className="inline-flex items-center gap-1.5"><RankBadge rank={v.rank} size={22} />{data.ranks[v.rank]}</span> : <span className="text-text-tertiary">Not rated</span>}</td>
                        <td className="px-3 py-2 font-bold tabular-nums">{v.score ?? ''}</td>
                        <td className="px-3 py-2 tabular-nums">{v.gain30 === null ? '' : `+${v.gain30}`}</td>
                        <td className="px-3 py-2 tabular-nums">{v.gain90 === null ? '' : `+${v.gain90}`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}

            <section aria-labelledby="rec-h">
              <h2 id="rec-h" className="text-xs font-semibold text-text-tertiary uppercase tracking-wide mb-2">Records in the last 30 days</h2>
              <Card className="p-4">
                {records.length === 0 ? <p className="text-sm text-text-secondary">No new records yet.</p> : (
                  <ul className="space-y-2">{records.slice(0, 30).map((r, i) => <li key={i} className="flex justify-between gap-3 text-sm"><span className="text-white"><b>{r.name}</b> · {r.lift}</span><span className="text-text-secondary tabular-nums">{r.score} · {new Date(r.at).toLocaleDateString()}</span></li>)}</ul>
                )}
              </Card>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
