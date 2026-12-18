'use client';
export const dynamic = 'force-dynamic';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { ChevronDown, ChevronRight, Trophy, Users } from 'lucide-react';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { strengthCall } from '@/lib/strength/client';
import { ATTENTION_LABEL, type CoachRow } from '@/lib/coachDashboard';
import { ClientActions } from '@/components/coach/ClientActions';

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
  const { profile, user } = useAuth();
  const router = useRouter();
  const staff = profile?.role === 'trainer' || profile?.role === 'admin';
  // Members never see a "trainers only" page: anyone else is sent back to their profile.
  useEffect(() => { if ((profile && !staff) || error === 'Trainers only') router.replace('/profile'); }, [profile, staff, error, router]);

  const load = () => strengthCall<Data>('/api/coach/clients').then(setData).catch((e) => setError((e as Error).message));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once the sign-in is known
  useEffect(() => { if (user) load(); }, [user?.uid]);

  const rows = data ? (filter === 'attention' ? data.clients.filter((c) => c.attention === 'inactive' || c.attention === 'slipping') : data.clients) : [];

  return (
    <div className="min-h-screen pb-28">
      <Header title="Coach" showBack />
      <div className="px-4 py-5 space-y-4 max-w-3xl mx-auto">
        {error && error !== 'Trainers only' && <Card className="p-5 text-sm text-text-secondary">{error}</Card>}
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

            {/* What a trainer can do. One per row so the titles never wrap unevenly. */}
            <div className="space-y-3">
              {([
                ['/coach/challenges', Trophy, 'Team challenges', 'Create a lift challenge for your clients and follow the standings'],
                ['/strength/team', Users, 'Team strength', 'Every client\'s rank on each lift, side by side'],
              ] as const).map(([href, Icon, title, sub]) => (
                <Link key={href} href={href} className="block">
                  <Card className="p-4 flex items-center gap-3 hover:bg-white/5 transition-colors">
                    <div className="w-11 h-11 rounded-xl border border-accent/30 bg-accent/10 flex items-center justify-center shrink-0"><Icon className="w-5 h-5 text-accent" aria-hidden /></div>
                    <div className="flex-1 min-w-0">
                      <p className="text-base font-bold text-white">{title}</p>
                      <p className="text-xs text-text-secondary">{sub}</p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-text-tertiary shrink-0" aria-hidden />
                  </Card>
                </Link>
              ))}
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
              {' '}Tap a client to message them or set their program, nutrition plan or a goal.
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
                  {/* The warning sits under the name: beside it, it squeezed names down to a few letters. */}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-white truncate">{c.name}</p>
                    <p className="text-xs text-text-secondary truncate">{c.program ? c.program.name : 'No program'} · last workout {ago(c.lastWorkoutAt)}</p>
                    {c.coaching && <span className="inline-block mt-1.5 mr-1.5 text-[11px] font-bold px-2 py-0.5 rounded-full bg-success/15 text-success">1:1 coaching</span>}
                    {c.attention && <span className={`inline-block mt-1.5 text-[11px] font-bold px-2 py-0.5 rounded-full ${c.attention === 'inactive' ? 'bg-red-500/15 text-red-300' : 'bg-accent/15 text-accent'}`}>{ATTENTION_LABEL[c.attention]}</span>}
                  </div>
                  <span className="shrink-0 text-right" title="Workouts in the last 7 days"><b className="block text-base font-black text-white tabular-nums leading-none">{c.workouts7}</b><span className="text-[10px] text-text-tertiary">this week</span></span>
                  <ChevronDown className={`w-4 h-4 text-text-tertiary shrink-0 transition-transform ${open === c.uid ? 'rotate-180' : ''}`} aria-hidden />
                </button>
                {open === c.uid && <ClientActions uid={c.uid} name={c.name} onChanged={load} />}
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
