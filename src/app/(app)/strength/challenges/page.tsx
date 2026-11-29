'use client';
export const dynamic = 'force-dynamic';

import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Header } from '@/components/layout/Header';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { getChallenges, challengeAction, challengeBadgeSrc, type ChallengeView } from '@/lib/strength/client';

const TYPES = { improvement: ['Biggest improvement', 'points gained'], highest: ['Highest rating', 'rating'], rankups: ['Most rank-ups', 'rank-ups'], three_lift: ['Three-lift total (bench, squat, deadlift)', 'combined rating'] } as const;
const field = 'mt-1 w-full rounded-xl bg-surface-elevated border border-white/10 px-3 py-2.5 text-sm text-white';
const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const iso = (t: number) => new Date(t - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export default function StrengthChallengesPage() {
  const [data, setData] = useState<Awaited<ReturnType<typeof getChallenges>> | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [form, setForm] = useState({ title: '', type: 'improvement' as keyof typeof TYPES, exerciseId: 'bench', start: iso(Date.now()), end: iso(Date.now() + 30 * 86400000), team: false });

  const load = useCallback(() => getChallenges().then(setData).catch((e) => setError((e as Error).message)), []);
  useEffect(() => { void load(); }, [load]);

  const act = async (key: string, body: Record<string, unknown>, done: string) => {
    setBusy(key);
    try { await challengeAction(body); toast.success(done); await load(); return true; }
    catch (e) { toast.error((e as Error).message); return false; }
    finally { setBusy(''); }
  };
  const liftName = (c: ChallengeView) => data?.lifts.find((l) => l.id === c.exerciseId)?.name;

  return (
    <div className="min-h-screen pb-28">
      <Header title="Strength challenges" showBack />
      <div className="px-4 py-5 space-y-4 max-w-3xl mx-auto">
        {error && <p className="text-sm text-danger">{error}</p>}
        {!data && !error && <div className="h-40 rounded-2xl bg-surface-elevated animate-pulse" />}
        {data && data.challenges.length === 0 && <Card className="p-5 text-sm text-text-secondary">No challenges running right now. New ones appear here when they open.</Card>}
        {data?.challenges.map((c) => (
          <Card key={c.id} className="p-4">
            <div className="flex items-start gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={challengeBadgeSrc(1, true)} alt="" className="w-14 h-14" />
              <div className="flex-1 min-w-0">
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-accent">{c.state === 'live' ? 'Live' : c.state === 'upcoming' ? 'Starts soon' : 'Finished'}{c.teamOf ? ' · Team only' : ''}</p>
                <p className="text-base font-black text-white">{c.title}</p>
                <p className="text-xs text-text-secondary">{TYPES[c.type][0]}{liftName(c) ? `: ${liftName(c)}` : ''} · {day(c.startAt)} to {day(c.endAt)} · {c.entrants} joined</p>
              </div>
            </div>
            {c.me && <p className="text-sm text-white mt-3">Your score: <b className="tabular-nums">{c.me.value}</b> {TYPES[c.type][1]}{c.me.review ? ' (a lift is being checked, so you are hidden from the standings for now)' : ''}</p>}
            {c.top.length > 0 && (
              <ol className="mt-3 divide-y divide-white/5">
                {c.top.map((e) => (
                  <li key={e.uid} className={`flex items-center gap-3 py-2 ${e.me ? 'bg-accent/10 -mx-2 px-2 rounded-xl' : ''}`}>
                    {e.place <= 3
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={challengeBadgeSrc(e.place, true)} alt={`Place ${e.place}`} className="w-7 h-7" />
                      : <span className="w-7 text-center text-sm font-black text-text-secondary">{e.place}</span>}
                    <span className="flex-1 min-w-0 text-sm font-semibold text-white truncate">{e.me ? 'You' : e.name}</span>
                    <span className="text-sm font-black text-white tabular-nums">{e.value}</span>
                  </li>
                ))}
              </ol>
            )}
            {c.top.length === 0 && c.state !== 'upcoming' && <p className="text-xs text-text-secondary mt-3">Nobody has scored yet.</p>}
            <div className="flex flex-wrap gap-2 mt-3">
              {c.state !== 'ended' && !c.me && <Button size="sm" loading={busy === c.id + 'j'} onClick={() => act(c.id + 'j', { action: 'join', id: c.id }, 'You are in')}>Join</Button>}
              {c.state !== 'ended' && c.me && <Button size="sm" variant="ghost" loading={busy === c.id + 'l'} onClick={() => act(c.id + 'l', { action: 'leave', id: c.id }, 'You left the challenge')}>Leave</Button>}
              {c.canDelete && <Button size="sm" variant="ghost" loading={busy === c.id + 'd'} onClick={() => { if (window.confirm(`Delete "${c.title}" and its standings?`)) void act(c.id + 'd', { action: 'delete', id: c.id }, 'Deleted'); }}>Delete</Button>}
            </div>
          </Card>
        ))}

        <Card className="p-4 text-xs text-text-secondary leading-relaxed">
          <p className="text-sm font-bold text-white mb-1">Rules</p>
          Only workouts you log after joining, and before the end date, count. Scores are strength ratings, already adjusted for sex and bodyweight. Improvement is measured from your rating when you joined. A lift far above the top standard, or a very large jump, is checked by an admin before it counts. The top three earn a challenge medal.
        </Card>

        {data?.canCreate && (
          <Card className="p-4">
            <p className="text-sm font-bold text-white">Create a challenge</p>
            <label className="block text-xs text-text-secondary mt-3">Title<input className={field} value={form.title} maxLength={60} placeholder="December bench press challenge" onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
            <label className="block text-xs text-text-secondary mt-3">Type
              <select className={field} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as keyof typeof TYPES })}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select>
            </label>
            {(form.type === 'improvement' || form.type === 'highest') && (
              <label className="block text-xs text-text-secondary mt-3">Lift
                <select className={field} value={form.exerciseId} onChange={(e) => setForm({ ...form, exerciseId: e.target.value })}>{data.lifts.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
              </label>
            )}
            <div className="grid grid-cols-2 gap-2 mt-3">
              <label className="text-xs text-text-secondary">Starts<input type="date" className={field} value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></label>
              <label className="text-xs text-text-secondary">Ends<input type="date" className={field} value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} /></label>
            </div>
            {data.canCreate === 'any'
              ? <label className="flex items-center gap-2 text-sm text-white mt-3"><input type="checkbox" checked={form.team} onChange={(e) => setForm({ ...form, team: e.target.checked })} className="w-4 h-4 accent-[#F5A623]" /> Private: only my own clients</label>
              : <p className="text-xs text-text-secondary mt-3">Only your own clients can see and join this challenge.</p>}
            <Button className="mt-3" loading={busy === 'create'} disabled={form.title.trim().length < 3} onClick={async () => {
              const ok = await act('create', { action: 'create', title: form.title, type: form.type, exerciseId: form.exerciseId, startAt: new Date(`${form.start}T00:00:00`).getTime(), endAt: new Date(`${form.end}T23:59:59`).getTime(), team: form.team }, 'Challenge created');
              if (ok) setForm({ ...form, title: '' });
            }}>Create challenge</Button>
          </Card>
        )}
      </div>
    </div>
  );
}
