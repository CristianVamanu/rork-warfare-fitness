'use client';
export const dynamic = 'force-dynamic';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Trophy, Users } from 'lucide-react';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { strengthCall } from '@/lib/strength/client';
import { ATTENTION_LABEL, type CoachRow } from '@/lib/coachDashboard';

interface Data { role: string; totals: { clients: number; activeThisWeek: number; needAttention: number; workouts7: number }; clients: CoachRow[]; capped: boolean }

const ago = (t: number | null) => {
  if (!t) return 'never';
  const d = Math.floor((Date.now() - t) / 86400000);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};
const runTime = (m: number) => `${Math.floor(m)}:${String(Math.round((m % 1) * 60)).padStart(2, '0')}`;

export default function CoachPage() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'attention'>('all');

  useEffect(() => { strengthCall<Data>('/api/coach/clients').then(setData).catch((e) => setError((e as Error).message)); }, []);

  const rows = data ? (filter === 'attention' ? data.clients.filter((c) => c.attention === 'inactive' || c.attention === 'slipping') : data.clients) : [];

  return (
    <div className="min-h-screen pb-28">
      <Header title="Coach dashboard" showBack />
      <div className="px-4 py-5 space-y-4 max-w-3xl mx-auto">
        {error && <Card className="p-5 text-sm text-text-secondary">{error === 'Trainers only' ? 'This page is for trainers. It shows the members assigned to you.' : error}</Card>}
        {!data && !error && <div className="h-40 rounded-2xl bg-surface-elevated animate-pulse" />}
        {data && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[['Clients', data.totals.clients], ['Trained this week', data.totals.activeThisWeek], ['Need attention', data.totals.needAttention], ['Workouts, 7 days', data.totals.workouts7]].map(([k, v]) => (
                <Card key={k as string} className="p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-text-tertiary">{k}</p>
                  <p className="text-3xl font-black text-white tabular-nums mt-1">{v}</p>
                </Card>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Link href="/strength/team"><Card className="p-4 flex items-center gap-3 hover:bg-white/5 transition-colors"><Users className="w-5 h-5 text-accent shrink-0" aria-hidden /><span className="text-sm font-bold text-white">Team strength</span></Card></Link>
              <Link href="/community/challenges"><Card className="p-4 flex items-center gap-3 hover:bg-white/5 transition-colors"><Trophy className="w-5 h-5 text-accent shrink-0" aria-hidden /><span className="text-sm font-bold text-white">Team challenges</span></Card></Link>
            </div>

            <div className="flex items-center gap-2">
              {(['all', 'attention'] as const).map((f) => (
                <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f}
                  className={`px-4 py-2 rounded-full text-sm font-bold border transition-colors ${filter === f ? 'bg-accent text-black border-accent' : 'border-white/12 text-text-secondary hover:text-white'}`}>
                  {f === 'all' ? `All (${data.clients.length})` : `Need attention (${data.totals.needAttention})`}
                </button>
              ))}
            </div>
            <p className="text-xs text-text-tertiary">
              {data.role === 'admin' ? 'As the admin you see every member.' : 'Only members assigned to you appear here.'}
              {data.capped && ' Showing the first 200.'}
            </p>

            {rows.length === 0 ? (
              <Card className="p-5 text-sm text-text-secondary">{data.clients.length === 0 ? 'No clients are assigned to you yet. The admin assigns members to a trainer.' : 'Nobody needs attention right now.'}</Card>
            ) : rows.map((c) => (
              <Card key={c.uid} className="p-0 overflow-hidden">
                <button type="button" onClick={() => setOpen(open === c.uid ? null : c.uid)} aria-expanded={open === c.uid} className="w-full p-4 flex items-center gap-3 text-left">
                  {c.photo
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={c.photo} alt="" className="w-10 h-10 rounded-full object-cover shrink-0" />
                    : <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-sm font-bold text-white shrink-0">{c.name.charAt(0).toUpperCase()}</div>}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-white truncate">{c.name}</p>
                    <p className="text-xs text-text-secondary truncate">{c.program ? c.program.name : 'No program'} · last workout {ago(c.lastWorkoutAt)}</p>
                  </div>
                  {c.attention && <span className={`text-[11px] font-bold px-2 py-1 rounded-full shrink-0 ${c.attention === 'inactive' ? 'bg-red-500/15 text-red-300' : 'bg-accent/15 text-accent'}`}>{ATTENTION_LABEL[c.attention]}</span>}
                  <span className="text-sm font-black text-white tabular-nums shrink-0 w-8 text-right" title="Workouts in the last 7 days">{c.workouts7}</span>
                  <ChevronDown className={`w-4 h-4 text-text-tertiary shrink-0 transition-transform ${open === c.uid ? 'rotate-180' : ''}`} aria-hidden />
                </button>
                {open === c.uid && (
                  <div className="px-4 pb-4 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                    {[
                      ['Workouts, 7 days', String(c.workouts7)], ['Workouts, 30 days', String(c.workouts30)], ['All-time workouts', String(c.totalWorkouts)],
                      ['Streak', `${c.streak} ${c.streak === 1 ? 'day' : 'days'}`], ['Last active', ago(c.lastActiveAt)],
                      ['Program progress', c.program ? (c.program.total > 0 ? `${c.program.done} of ${c.program.total}` : `${c.program.done} done`) : 'None'],
                      ['Bodyweight', c.weightKg ? `${Math.round(c.weightKg * 10) / 10} kg` : 'Not logged'],
                      ['Latest PT test', c.ptTest ? `${c.ptTest.totalScore} (${c.ptTest.tier.replace('-', ' ')}), ${ago(c.ptTest.at)}` : 'Not taken'],
                      ...(c.ptTest ? [['PT test detail', `${c.ptTest.pushups} push-ups · ${c.ptTest.situps} sit-ups · run ${runTime(c.ptTest.runMinutes)}`]] : []),
                    ].map(([k, v]) => (
                      <div key={k} className="rounded-xl bg-black/30 border border-white/8 px-3 py-2.5">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-text-tertiary">{k}</p>
                        <p className="text-sm font-bold text-white mt-0.5">{v}</p>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
