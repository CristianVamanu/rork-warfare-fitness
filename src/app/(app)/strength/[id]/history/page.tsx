'use client';
export const dynamic = 'force-dynamic';

import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { useAuth } from '@/contexts/AuthContext';
import { getStrengthMe, getStrengthHistory, type StrengthMe, type HistoryRow } from '@/lib/strength/client';
import { rankIndex, scoreSet, LBS_PER_KG } from '@/lib/strength/engine';
import { LineChart } from '@/components/strength/LineChart';
import { RankBadge } from '@/components/strength/StrengthBits';

const RANGES = [[30, '30 days'], [90, '90 days'], [182, '6 months'], [365, '1 year'], [0, 'All time']] as const;

export default function LiftHistoryPage() {
  const { id } = useParams<{ id: string }>();
  const { profile: user } = useAuth();
  const unit: 'kg' | 'lbs' = user?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const [me, setMe] = useState<StrengthMe | null>(null);
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  const [error, setError] = useState('');
  const [days, setDays] = useState<number>(90);
  const [current, setCurrent] = useState(false);

  useEffect(() => {
    Promise.all([getStrengthMe(), getStrengthHistory(id)]).then(([m, h]) => { setMe(m); setRows(h.rows); }).catch((e) => setError((e as Error).message));
  }, [id]);

  const model = me?.config.exercises[id];
  const conv = (kg: number) => (unit === 'lbs' ? kg * LBS_PER_KG : kg);

  // Every row re-rated on today's standards: one scale for records and rank
  // dates, so a change of standards never creates or removes a record.
  const rated = useMemo(() => {
    if (!me || !model || !rows) return [];
    return rows.map((r) => {
      const res = scoreSet(model, me.profile.sex ?? undefined, r.bodyweightKg ?? undefined, { weightKg: r.weightKg, reps: r.reps, rir: r.rir ?? undefined }, me.config);
      return { ...r, now: res.ok ? res.score : r.score };
    });
  }, [me, model, rows]);

  if (error) return <div className="min-h-screen"><Header title="History" showBack /><p className="px-4 py-10 text-center text-sm text-text-secondary">{error}</p></div>;
  if (!me || !rows) return <div className="min-h-screen"><Header title="History" showBack /><div className="px-4 py-6 space-y-3">{[0, 1].map((i) => <div key={i} className="h-40 rounded-2xl bg-surface-elevated animate-pulse" />)}</div></div>;
  if (!model) return <div className="min-h-screen"><Header title="History" showBack /><p className="px-4 py-10 text-center text-sm text-text-secondary">This lift is not ranked.</p></div>;

  const cfg = me.config;
  const since = days ? Date.now() - days * 86400000 : 0;
  const win = rated.filter((r) => r.at >= since);
  const date = (t: number) => new Date(t).toLocaleDateString();
  const versions = Array.from(new Set(rated.map((r) => r.version))).sort((a, b) => a - b);
  const markers = versions.slice(1).map((v) => ({ x: rated.find((r) => r.version === v)!.at, label: `v${v}` }));
  const mixed = versions.length > 1 || (versions[0] !== undefined && versions[0] !== cfg.version);

  let top = 0;
  const records = rated.filter((r) => { if (r.now > top) { top = r.now; return true; } return false; });
  const rankDates = cfg.ranks.map((rk, i) => ({ rk, i, first: rated.find((r) => rankIndex(r.now, cfg.ranks) >= i) })).filter((x) => x.first);
  const first = win[0], last = win[win.length - 1];
  const change = first && last ? Math.max(...win.map((r) => r.now)) - first.now : 0;

  return (
    <div className="min-h-screen pb-28">
      <Header title={`${model.name} history`} showBack />
      <div className="px-4 py-5 space-y-5 max-w-3xl mx-auto">
        <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-1" role="tablist" aria-label="Period">
          {RANGES.map(([d, label]) => (
            <button key={d} role="tab" aria-selected={days === d} onClick={() => setDays(d)} className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border ${days === d ? 'bg-accent text-black border-accent' : 'border-white/10 text-text-secondary'}`}>{label}</button>
          ))}
        </div>

        {rated.length === 0 ? (
          <Card className="p-5 text-sm text-text-secondary">No rated sets yet. Log a working set of {model.name.toLowerCase()} and it shows up here.</Card>
        ) : (
          <>
            <Card className="p-4">
              <div className="flex items-center justify-between gap-3 mb-1">
                <h2 className="text-sm font-bold text-white">Strength rating</h2>
                {mixed && (
                  <label className="flex items-center gap-2 text-[11px] text-text-secondary">
                    <input type="checkbox" checked={current} onChange={(e) => setCurrent(e.target.checked)} className="w-4 h-4 accent-accent" /> Use today&apos;s standards
                  </label>
                )}
              </div>
              <LineChart title="Rating" points={win.map((r) => ({ x: r.at, y: current ? r.now : r.score, label: `${date(r.at)}: ${current ? r.now : r.score} (${cfg.ranks[rankIndex(current ? r.now : r.score, cfg.ranks)].name})${current ? '' : `, standards v${r.version}`}` }))} markers={current ? [] : markers} />
              <p className="text-xs text-text-secondary mt-2">
                {win.length > 1 ? <>{change > 0 ? `Up ${change} points` : 'No gain'} in this period, measured on today&apos;s standards.</> : 'One rated workout in this period.'}
                {mixed && !current && ' The dashed line marks a change of scoring standards: a step there is the standards changing, not your strength. Tick the box to see every workout on today’s standards.'}
              </p>
            </Card>

            {model.metric !== 'reps' && (
              <Card className="p-4">
                <h2 className="text-sm font-bold text-white mb-1">Estimated one-rep max{model.metric === 'system' ? ' (added weight)' : ''}</h2>
                <LineChart title="Estimated max" unit={unit} color="var(--accent-light)" points={win.filter((r) => r.e1rmKg !== null).map((r) => ({ x: r.at, y: conv(r.e1rmKg!), label: `${date(r.at)}: ${Math.round(conv(r.e1rmKg!))} ${unit} from ${Math.round(conv(r.weightKg))} ${unit} x ${r.reps}` }))} />
                <p className="text-xs text-text-secondary mt-2">This never depends on the scoring standards: it is your own lifting, in {unit}.</p>
              </Card>
            )}

            <Card className="p-4">
              <h2 className="text-sm font-bold text-white mb-1">Bodyweight at each lift</h2>
              <LineChart title="Bodyweight" unit={unit} color="#9ED6FF" points={win.filter((r) => r.bodyweightKg).map((r) => ({ x: r.at, y: conv(r.bodyweightKg!), label: `${date(r.at)}: ${Math.round(conv(r.bodyweightKg!) * 10) / 10} ${unit}` }))} />
            </Card>

            <section aria-labelledby="rk-h">
              <h2 id="rk-h" className="text-xs font-semibold text-text-tertiary uppercase tracking-wide mb-2">Rank progression</h2>
              <Card className="p-2">
                <ol>
                  {rankDates.reverse().map(({ rk, i, first: f }) => (
                    <li key={rk.key} className="flex items-center gap-3 px-2 py-2">
                      <RankBadge rank={i} size={36} />
                      <span className="flex-1 text-sm font-bold text-white">{rk.name}</span>
                      <span className="text-xs text-text-secondary">{date(f!.at)}</span>
                    </li>
                  ))}
                </ol>
              </Card>
            </section>

            <section aria-labelledby="pr-h">
              <h2 id="pr-h" className="text-xs font-semibold text-text-tertiary uppercase tracking-wide mb-2">Personal records ({records.length})</h2>
              <Card className="p-0 overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead><tr className="text-text-tertiary">{['Date', 'Set', 'Est. max', 'Bodyweight', 'Rating'].map((h) => <th key={h} className="px-3 py-2 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
                  <tbody>
                    {[...records].reverse().map((r) => (
                      <tr key={r.at} className="border-t border-white/5 text-white">
                        <td className="px-3 py-2 whitespace-nowrap">{date(r.at)}</td>
                        <td className="px-3 py-2 whitespace-nowrap tabular-nums">{model.metric === 'reps' ? `${r.reps} reps` : `${model.metric === 'system' ? '+' : ''}${Math.round(conv(r.weightKg))} ${unit} x ${r.reps}`}{r.rir ? ` (${r.rir >= 4 ? '4+' : r.rir} left)` : ''}</td>
                        <td className="px-3 py-2 tabular-nums">{r.e1rmKg !== null ? `${Math.round(conv(r.e1rmKg))} ${unit}` : ''}</td>
                        <td className="px-3 py-2 tabular-nums">{r.bodyweightKg ? `${Math.round(conv(r.bodyweightKg))} ${unit}` : ''}</td>
                        <td className="px-3 py-2 font-bold tabular-nums">{r.now}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
              <p className="text-[11px] text-text-tertiary mt-2">Records and rank dates are judged on today&apos;s standards (version {cfg.version}), so a change of standards never adds or removes one.</p>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
